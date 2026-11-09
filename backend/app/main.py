import logging
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import BackgroundTasks, Depends, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from . import notion, transcribe
from .ai import ClaudeExtractor, ExtractionError, Extractor
from .auth import current_user
from .config import get_settings
from .crypto import decrypt, encrypt
from .models import Capture, NotionConnection, ReviewItem
from .store import MemoryStore, PostgresStore, Store

log = logging.getLogger("alfred")
logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    if not hasattr(app.state, "store"):
        if s.database_url:
            store = PostgresStore(s.database_url)
            await store.open()
            app.state.store = store
        elif s.is_dev:
            log.warning("DATABASE_URL not set: using the in-memory store (data is lost on restart)")
            app.state.store = MemoryStore()
        else:
            raise RuntimeError("DATABASE_URL is required outside development")
    if not hasattr(app.state, "extractor"):
        app.state.extractor = ClaudeExtractor()
    yield
    if isinstance(app.state.store, PostgresStore):
        await app.state.store.close()


app = FastAPI(title="Alfred API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[get_settings().frontend_url],
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_store(request: Request) -> Store:
    return request.app.state.store


def get_extractor(request: Request) -> Extractor:
    return request.app.state.extractor


# ---------------------------------------------------------------- Notion helpers


async def notion_client_for(store: Store, conn: NotionConnection) -> notion.NotionClient:
    async def refresh() -> str | None:
        if not conn.refresh_token_enc:
            return None
        try:
            tokens = await notion.refresh_tokens(decrypt(conn.refresh_token_enc))
        except notion.NotionError:
            log.warning("Notion token refresh failed for %s", conn.user_id)
            return None
        conn.access_token_enc = encrypt(tokens["access_token"])
        if tokens.get("refresh_token"):
            conn.refresh_token_enc = encrypt(tokens["refresh_token"])
        await store.save_connection(conn)
        return tokens["access_token"]

    return notion.NotionClient(decrypt(conn.access_token_enc), on_unauthorized=refresh)


# ---------------------------------------------------------------- capture processing


async def process_capture(store: Store, extractor: Extractor, user_id: str, capture_id: str) -> None:
    capture = await store.get_capture(user_id, capture_id)
    if not capture:
        return
    try:
        context: dict = {}
        conn = await store.get_connection(user_id)
        if conn and conn.data_sources:
            client = await notion_client_for(store, conn)
            try:
                context = await notion.fetch_context(client, conn.data_sources)
            finally:
                await client.aclose()
        capture.proposal = await extractor.extract(
            capture.raw_input, capture.timezone, context, capture.answers
        )
        capture.status = "needs_review"
        capture.error = None
    except ExtractionError as e:
        capture.status, capture.error = "failed", str(e)
    except Exception:
        log.exception("Processing capture %s failed", capture_id)
        capture.status, capture.error = "failed", "Something went wrong while processing."
    await store.update_capture(capture)


# ---------------------------------------------------------------- routes


@app.get("/health")
async def health():
    return {"ok": True}


@app.get("/me")
async def me(user_id: str = Depends(current_user), store: Store = Depends(get_store)):
    conn = await store.get_connection(user_id)
    return {
        "user_id": user_id,
        "notion": {
            "connected": bool(conn and conn.data_sources),
            "workspace_name": conn.workspace_name if conn else None,
            "root_page_url": conn.root_page_url if conn else None,
        },
        "server_transcription": transcribe.available(),
    }


APP_STATE_PREFIX = "app."
APP_RETURN_URL = "alfred://notion"


@app.get("/notion/authorize")
async def notion_authorize(
    client: Literal["web", "app"] = "web",
    user_id: str = Depends(current_user),
    store: Store = Depends(get_store),
):
    s = get_settings()
    if not s.notion_client_id:
        raise HTTPException(503, "Notion integration is not configured on the server")
    # The iOS app gets sent back through its URL scheme instead of the web settings page.
    state = await store.create_oauth_state(user_id, APP_STATE_PREFIX if client == "app" else "")
    return {"url": notion.authorize_url(state)}


@app.get("/notion/callback")
async def notion_callback(
    state: str = "",
    code: str | None = None,
    error: str | None = None,
    store: Store = Depends(get_store),
):
    base = (
        APP_RETURN_URL
        if state.startswith(APP_STATE_PREFIX)
        else f"{get_settings().frontend_url.rstrip('/')}/settings"
    )

    def back(status: str) -> RedirectResponse:
        return RedirectResponse(f"{base}?notion={status}")

    user_id = await store.consume_oauth_state(state) if state else None
    if not user_id:
        return back("invalid_state")
    if error or not code:
        return back("cancelled")

    try:
        tokens = await notion.exchange_code(code)
        existing = await store.get_connection(user_id)
        conn = NotionConnection(
            user_id=user_id,
            access_token_enc=encrypt(tokens["access_token"]),
            refresh_token_enc=encrypt(tokens["refresh_token"]) if tokens.get("refresh_token") else None,
            workspace_id=tokens["workspace_id"],
            workspace_name=tokens.get("workspace_name"),
            bot_id=tokens["bot_id"],
        )
        # Reconnecting to the same workspace keeps the existing databases.
        if existing and existing.workspace_id == conn.workspace_id and existing.data_sources:
            conn.root_page_id = existing.root_page_id
            conn.root_page_url = existing.root_page_url
            conn.data_sources = existing.data_sources
        await store.save_connection(conn)

        if not conn.data_sources:
            client = await notion_client_for(store, conn)
            try:
                conn.root_page_id, conn.root_page_url, conn.data_sources = await notion.setup_workspace(client)
            finally:
                await client.aclose()
            await store.save_connection(conn)
    except notion.NotionError as e:
        log.warning("Notion connect failed: %s", e)
        return back("error")
    return back("connected")


@app.delete("/notion/connection")
async def notion_disconnect(user_id: str = Depends(current_user), store: Store = Depends(get_store)):
    await store.delete_connection(user_id)
    return {"ok": True}


@app.post("/transcribe")
async def transcribe_audio(audio: UploadFile = File(...), _: str = Depends(current_user)):
    if not transcribe.available():
        raise HTTPException(501, "Server transcription is not configured")
    data = await audio.read()
    try:
        text = await transcribe.transcribe(data, audio.filename or "audio.webm", audio.content_type or "audio/webm")
    except transcribe.TranscriptionError as e:
        raise HTTPException(502, str(e)) from e
    return {"text": text}


class CaptureIn(BaseModel):
    text: str = Field(min_length=1, max_length=20000)
    source: Literal["voice", "text"] = "text"
    timezone: str = "UTC"


@app.post("/captures", response_model=Capture)
async def create_capture(
    body: CaptureIn,
    background: BackgroundTasks,
    user_id: str = Depends(current_user),
    store: Store = Depends(get_store),
    extractor: Extractor = Depends(get_extractor),
):
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Nothing to capture")
    capture = await store.create_capture(user_id, body.source, text, body.timezone)
    background.add_task(process_capture, store, extractor, user_id, capture.id)
    return capture


@app.get("/captures", response_model=list[Capture])
async def list_captures(user_id: str = Depends(current_user), store: Store = Depends(get_store)):
    return await store.list_captures(user_id)


async def _load(store: Store, user_id: str, capture_id: str) -> Capture:
    capture = await store.get_capture(user_id, capture_id)
    if not capture:
        raise HTTPException(404, "Capture not found")
    return capture


@app.get("/captures/{capture_id}", response_model=Capture)
async def get_capture(capture_id: str, user_id: str = Depends(current_user), store: Store = Depends(get_store)):
    return await _load(store, user_id, capture_id)


class AnswerIn(BaseModel):
    answer: str = Field(min_length=1, max_length=5000)


@app.post("/captures/{capture_id}/answer", response_model=Capture)
async def answer_capture(
    capture_id: str,
    body: AnswerIn,
    background: BackgroundTasks,
    user_id: str = Depends(current_user),
    store: Store = Depends(get_store),
    extractor: Extractor = Depends(get_extractor),
):
    capture = await _load(store, user_id, capture_id)
    if capture.status != "needs_review":
        raise HTTPException(409, f"Capture is {capture.status}")
    capture.answers.append(body.answer.strip())
    capture.status = "processing"
    await store.update_capture(capture)
    background.add_task(process_capture, store, extractor, user_id, capture.id)
    return capture


@app.post("/captures/{capture_id}/retry", response_model=Capture)
async def retry_capture(
    capture_id: str,
    background: BackgroundTasks,
    user_id: str = Depends(current_user),
    store: Store = Depends(get_store),
    extractor: Extractor = Depends(get_extractor),
):
    capture = await _load(store, user_id, capture_id)
    if capture.status not in ("failed", "needs_review"):
        raise HTTPException(409, f"Capture is {capture.status}")
    capture.status, capture.error = "processing", None
    await store.update_capture(capture)
    background.add_task(process_capture, store, extractor, user_id, capture.id)
    return capture


class ConfirmIn(BaseModel):
    items: list[ReviewItem]


@app.post("/captures/{capture_id}/confirm", response_model=Capture)
async def confirm_capture(
    capture_id: str,
    body: ConfirmIn,
    user_id: str = Depends(current_user),
    store: Store = Depends(get_store),
):
    capture = await _load(store, user_id, capture_id)
    if capture.status not in ("needs_review", "failed"):
        raise HTTPException(409, f"Capture is {capture.status}")
    conn = await store.get_connection(user_id)
    if not conn or not conn.data_sources:
        raise HTTPException(409, "Connect Notion first")

    items = body.items
    if not any(i.action == "create" for i in items):
        # Nothing selected: keep the original input as a note so it is never lost.
        items = [_as_note(capture)]

    capture.status = "saving"
    await store.update_capture(capture)
    client = await notion_client_for(store, conn)
    try:
        await notion.save_capture(client, conn.data_sources, capture, items)
        capture.status, capture.error = "saved", None
    except notion.NotionError as e:
        log.warning("Saving capture %s to Notion failed: %s", capture_id, e)
        capture.status, capture.error = "failed", "Couldn't save to Notion. Your input is kept; try again."
    finally:
        await client.aclose()
    return await store.update_capture(capture)


def _as_note(capture: Capture) -> ReviewItem:
    return ReviewItem(
        kind="note",
        title=capture.raw_input[:80],
        details="",
        intent="passing_thought",
        due_date=None,
        priority=None,
        project=None,
        horizon=None,
        frequency=None,
        entry_date=None,
        tags=[],
        related_goal_id=None,
        related_habit_id=None,
        duplicate_of_id=None,
    )


@app.post("/captures/{capture_id}/discard", response_model=Capture)
async def discard_capture(capture_id: str, user_id: str = Depends(current_user), store: Store = Depends(get_store)):
    capture = await _load(store, user_id, capture_id)
    if capture.status in ("saving", "saved"):
        raise HTTPException(409, f"Capture is {capture.status}")
    capture.status = "discarded"
    return await store.update_capture(capture)
