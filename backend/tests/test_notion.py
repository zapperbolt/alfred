from datetime import UTC, datetime

import pytest

from app import notion
from app.models import Capture, Extraction, ReviewItem
from app.ai import build_user_message
from tests.test_api import item

DS = {k: f"ds-{k}" for k, _, _ in notion.DATABASES}


def review(**kw):
    return ReviewItem(**item(**kw).model_dump())


@pytest.mark.parametrize("kind,key", [
    ("task", "tasks"), ("goal", "goals"), ("habit", "habits"), ("habit_checkin", "habit_log"),
    ("journal", "journal"), ("idea", "ideas"), ("memory", "ideas"),
])
def test_item_pages_match_database_schemas(kind, key):
    db_key, body = notion._item_page(review(kind=kind), DS, "inbox-1", "2026-11-09")
    assert db_key == key
    assert body["parent"] == {"type": "data_source_id", "data_source_id": f"ds-{key}"}
    schema = notion._schemas(DS)[key]
    assert set(body["properties"]) <= set(schema), set(body["properties"]) - set(schema)
    assert body["properties"]["Source"] == {"relation": [{"id": "inbox-1"}]}


def test_notes_stay_in_inbox():
    assert notion._item_page(review(kind="note"), DS, "inbox-1", "2026-11-09") is None


def test_rich_text_chunks_long_text():
    chunks = notion.rich_text("x" * 4500)
    assert [len(c["text"]["content"]) for c in chunks] == [2000, 2000, 500]


def test_relations_point_at_earlier_databases():
    created: dict[str, str] = {}
    for key, _, _ in notion.DATABASES:
        for prop in notion._schemas(created)[key].values():
            if "relation" in prop:
                assert prop["relation"]["data_source_id"], f"{key} relation created before its target"
        created[key] = f"ds-{key}"


class FakeClient:
    def __init__(self):
        self.pages = []

    async def create_page(self, body):
        self.pages.append(body)
        if len(self.pages) == 3:
            raise notion.NotionError("boom", 500)
        return {"id": f"page-{len(self.pages)}", "url": "https://notion.so/x"}


async def test_save_is_resumable_after_partial_failure():
    cap = Capture(
        id="c1", user_id="u", source="voice", raw_input="two things", timezone="UTC",
        status="saving", proposal=Extraction(summary="s", items=[], clarifying_question=None),
        created_at=datetime.now(UTC), updated_at=datetime.now(UTC),
    )
    items = [review(title="A"), review(kind="idea", title="B")]
    client = FakeClient()
    with pytest.raises(notion.NotionError):
        await notion.save_capture(client, DS, cap, items)
    assert cap.inbox_page_id == "page-1" and [s.title for s in cap.saved] == ["A"]
    await notion.save_capture(client, DS, cap, items)
    assert [s.title for s in cap.saved] == ["A", "B"]
    assert len(client.pages) == 4  # inbox, A, failed B, B — no duplicate inbox or A


def test_extraction_schema_is_valid_for_structured_outputs():
    from anthropic.lib._parse._transform import transform_schema
    schema = transform_schema(Extraction)
    assert schema["type"] == "object"
    assert schema.get("additionalProperties") is False


def test_prompt_includes_local_date_and_input():
    msg = build_user_message("by Friday", "Asia/Kolkata", {}, ["this Friday"])
    assert "Asia/Kolkata" in msg and "<input>\n\nby Friday" in msg and "this Friday" in msg
