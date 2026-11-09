import asyncio

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from app import main, notion
from app.config import get_settings
from app.models import Extraction, ExtractedItem, NotionConnection
from app.store import MemoryStore

USER = "00000000-0000-0000-0000-000000000001"


def item(**kw) -> ExtractedItem:
    base = dict(
        kind="task", title="Finish internship project", details="", intent="commitment",
        due_date="2026-11-13", priority="high", project="Internship", horizon=None,
        frequency=None, entry_date=None, tags=[], related_goal_id=None,
        related_habit_id=None, duplicate_of_id=None,
    )
    base.update(kw)
    return ExtractedItem(**base)


class FakeExtractor:
    def __init__(self):
        self.calls = []

    async def extract(self, raw_input, timezone, context, answers):
        self.calls.append((raw_input, timezone, context, list(answers)))
        return Extraction(
            summary="You need to finish your internship project by Friday.",
            items=[item()],
            clarifying_question=None if answers else "Which Friday?",
        )


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("DEV_USER_ID", USER)
    monkeypatch.setenv("TOKEN_ENCRYPTION_KEY", Fernet.generate_key().decode())
    monkeypatch.setenv("DATABASE_URL", "")
    get_settings.cache_clear()
    store, extractor = MemoryStore(), FakeExtractor()
    main.app.state.store = store
    main.app.state.extractor = extractor
    saved_pages = []

    async def fake_context(client, ds):
        return {"open_tasks": [], "active_goals": [], "habits": []}

    async def fake_save(client, ds, capture, items):
        capture.inbox_page_id = "inbox-page"
        for it in items:
            if it.action == "create":
                saved_pages.append(it)
                capture.saved.append(notion.SavedRecord(kind=it.kind, title=it.title, page_id="p1"))

    monkeypatch.setattr(notion, "fetch_context", fake_context)
    monkeypatch.setattr(notion, "save_capture", fake_save)
    with TestClient(main.app) as client:
        yield client, store, extractor, saved_pages
    del main.app.state.store
    del main.app.state.extractor
    get_settings.cache_clear()


def connect(store):
    from app.crypto import encrypt
    asyncio.run(store.save_connection(NotionConnection(
        user_id=USER, access_token_enc=encrypt("tok"), workspace_id="w", bot_id="b",
        data_sources={k: f"ds-{k}" for k, _, _ in notion.DATABASES},
    )))


def test_capture_flow_review_answer_confirm(env):
    client, store, extractor, saved = env
    connect(store)

    r = client.post("/captures", json={"text": "Remind me to finish my internship project by Friday", "timezone": "Europe/London"})
    assert r.status_code == 200
    cid = r.json()["id"]

    c = client.get(f"/captures/{cid}").json()
    assert c["status"] == "needs_review"
    assert c["raw_input"] == "Remind me to finish my internship project by Friday"
    assert c["proposal"]["clarifying_question"] == "Which Friday?"
    assert extractor.calls[0][1] == "Europe/London"

    r = client.post(f"/captures/{cid}/answer", json={"answer": "This Friday"})
    assert r.status_code == 200
    c = client.get(f"/captures/{cid}").json()
    assert c["status"] == "needs_review"
    assert extractor.calls[-1][3] == ["This Friday"]
    assert c["proposal"]["clarifying_question"] is None

    items = c["proposal"]["items"]
    items[0]["title"] = "Finish internship project (edited)"
    r = client.post(f"/captures/{cid}/confirm", json={"items": items})
    assert r.status_code == 200
    assert r.json()["status"] == "saved"
    assert saved[0].title == "Finish internship project (edited)"


def test_confirm_with_everything_skipped_keeps_input_as_note(env):
    client, store, _, saved = env
    connect(store)
    cid = client.post("/captures", json={"text": "random thought"}).json()["id"]
    items = client.get(f"/captures/{cid}").json()["proposal"]["items"]
    items[0]["action"] = "skip"
    r = client.post(f"/captures/{cid}/confirm", json={"items": items})
    assert r.json()["status"] == "saved"
    assert [s.kind for s in saved] == ["note"]
    assert saved[0].title == "random thought"


def test_confirm_requires_notion(env):
    client, *_ = env
    cid = client.post("/captures", json={"text": "hello"}).json()["id"]
    items = client.get(f"/captures/{cid}").json()["proposal"]["items"]
    assert client.post(f"/captures/{cid}/confirm", json={"items": items}).status_code == 409


def test_extraction_failure_keeps_raw_input(env):
    client, store, extractor, _ = env
    from app.ai import ExtractionError

    async def boom(*a):
        raise ExtractionError("AI processing failed (500).")

    extractor.extract = boom
    cid = client.post("/captures", json={"text": "Had a productive day"}).json()["id"]
    c = client.get(f"/captures/{cid}").json()
    assert c["status"] == "failed"
    assert c["raw_input"] == "Had a productive day"
    assert "500" in c["error"]


def test_users_cannot_see_each_others_captures(env):
    client, store, *_ = env
    other = asyncio.run(store.create_capture("someone-else", "text", "secret", "UTC"))
    assert client.get(f"/captures/{other.id}").status_code == 404
    assert all(c["id"] != other.id for c in client.get("/captures").json())


def test_auth_required_outside_development(env, monkeypatch):
    client, *_ = env
    monkeypatch.setenv("ENVIRONMENT", "production")
    get_settings.cache_clear()
    assert client.get("/captures").status_code == 401


def test_notion_callback_returns_to_app_or_web(env, monkeypatch):
    client, store, *_ = env
    monkeypatch.setenv("NOTION_CLIENT_ID", "cid")
    get_settings.cache_clear()
    app_url = client.get("/notion/authorize?client=app").json()["url"]
    app_state = app_url.split("state=")[1]
    r = client.get(f"/notion/callback?state={app_state}&error=access_denied", follow_redirects=False)
    assert r.headers["location"] == "alfred://notion?notion=cancelled"

    web_state = client.get("/notion/authorize").json()["url"].split("state=")[1]
    r = client.get(f"/notion/callback?state={web_state}&error=access_denied", follow_redirects=False)
    assert r.headers["location"] == "http://localhost:3000/settings?notion=cancelled"
