"""Notion API: OAuth, workspace setup, context lookup and record creation."""

import asyncio
import base64
import logging
from collections.abc import Awaitable, Callable
from datetime import date
from urllib.parse import urlencode

import httpx

from .config import get_settings
from .models import Capture, ReviewItem, SavedRecord

log = logging.getLogger(__name__)

API = "https://api.notion.com/v1"
NOTION_VERSION = "2026-03-11"
RICH_TEXT_LIMIT = 2000


class NotionError(Exception):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


# ---------------------------------------------------------------- OAuth


def authorize_url(state: str) -> str:
    s = get_settings()
    query = urlencode(
        {
            "client_id": s.notion_client_id,
            "redirect_uri": s.notion_redirect_uri,
            "response_type": "code",
            "owner": "user",
            "state": state,
        }
    )
    return f"{API}/oauth/authorize?{query}"


def _basic_auth() -> str:
    s = get_settings()
    raw = f"{s.notion_client_id}:{s.notion_client_secret}".encode()
    return "Basic " + base64.b64encode(raw).decode()


async def _token_request(body: dict) -> dict:
    async with httpx.AsyncClient(timeout=30) as http:
        r = await http.post(
            f"{API}/oauth/token",
            json=body,
            headers={"Authorization": _basic_auth(), "Notion-Version": NOTION_VERSION},
        )
    if r.status_code != 200:
        raise NotionError(f"Notion token request failed: {r.text}", r.status_code)
    return r.json()


async def exchange_code(code: str) -> dict:
    return await _token_request(
        {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": get_settings().notion_redirect_uri,
        }
    )


async def refresh_tokens(refresh_token: str) -> dict:
    return await _token_request({"grant_type": "refresh_token", "refresh_token": refresh_token})


# ---------------------------------------------------------------- client


class NotionClient:
    """Thin async client. `on_unauthorized` may refresh the token and return a new one."""

    def __init__(
        self,
        token: str,
        on_unauthorized: Callable[[], Awaitable[str | None]] | None = None,
    ) -> None:
        self.token = token
        self.on_unauthorized = on_unauthorized
        self.http = httpx.AsyncClient(base_url=API, timeout=30)

    async def aclose(self) -> None:
        await self.http.aclose()

    async def request(self, method: str, path: str, json: dict | None = None) -> dict:
        refreshed = False
        for attempt in range(4):
            r = await self.http.request(
                method,
                path,
                json=json,
                headers={
                    "Authorization": f"Bearer {self.token}",
                    "Notion-Version": NOTION_VERSION,
                },
            )
            if r.status_code == 401 and self.on_unauthorized and not refreshed:
                refreshed = True
                new_token = await self.on_unauthorized()
                if new_token:
                    self.token = new_token
                    continue
            if r.status_code in (429, 502, 503, 504) and attempt < 3:
                await asyncio.sleep(float(r.headers.get("Retry-After", 2**attempt)))
                continue
            if r.status_code >= 400:
                raise NotionError(f"Notion {method} {path} failed: {r.text[:500]}", r.status_code)
            return r.json()
        raise NotionError(f"Notion {method} {path} kept failing", r.status_code)

    async def create_page(self, body: dict) -> dict:
        return await self.request("POST", "/pages", body)

    async def create_database(self, body: dict) -> dict:
        return await self.request("POST", "/databases", body)

    async def get_database(self, database_id: str) -> dict:
        return await self.request("GET", f"/databases/{database_id}")

    async def query(self, data_source_id: str, body: dict) -> dict:
        return await self.request("POST", f"/data_sources/{data_source_id}/query", body)

    async def search_pages(self) -> dict:
        return await self.request(
            "POST",
            "/search",
            {"filter": {"property": "object", "value": "page"}, "page_size": 50},
        )


# ---------------------------------------------------------------- property helpers


def rich_text(text: str) -> list[dict]:
    text = text or ""
    chunks = [text[i : i + RICH_TEXT_LIMIT] for i in range(0, len(text), RICH_TEXT_LIMIT)] or [""]
    return [{"type": "text", "text": {"content": c}} for c in chunks[:100]]


def title(text: str) -> dict:
    return {"title": rich_text(text[:RICH_TEXT_LIMIT])}


def select(name: str | None) -> dict:
    return {"select": {"name": name} if name else None}


def date_prop(iso: str | None) -> dict:
    return {"date": {"start": iso} if iso else None}


def relation(*page_ids: str | None) -> dict:
    return {"relation": [{"id": pid} for pid in page_ids if pid]}


def plain_title(page: dict) -> str:
    for prop in page.get("properties", {}).values():
        if prop.get("type") == "title":
            return "".join(t.get("plain_text", "") for t in prop.get("title", []))
    return ""


def _opts(*names: str) -> dict:
    return {"options": [{"name": n} for n in names]}


# ---------------------------------------------------------------- workspace setup


def _schemas(ds: dict[str, str]) -> dict[str, dict]:
    """Property schemas per database. `ds` holds data source ids created so far (for relations)."""
    source = {"Source": {"relation": {"data_source_id": ds.get("inbox", ""), "single_property": {}}}}
    return {
        "inbox": {
            "Name": {"title": {}},
            "Original Input": {"rich_text": {}},
            "Alfred Summary": {"rich_text": {}},
            "Input": {"select": _opts("Voice", "Text")},
            "Status": {"select": _opts("Processed", "Note", "Unprocessed")},
            "Captured": {"date": {}},
        },
        "goals": {
            "Name": {"title": {}},
            "Horizon": {"select": _opts("Short-term", "Long-term")},
            "Status": {"select": _opts("Active", "Achieved", "Paused")},
            "Target Date": {"date": {}},
            "Progress": {"number": {"format": "percent"}},
            "Milestones": {"rich_text": {}},
            **source,
        },
        "tasks": {
            "Name": {"title": {}},
            "Description": {"rich_text": {}},
            "Priority": {"select": _opts("High", "Medium", "Low")},
            "Due": {"date": {}},
            "Status": {"select": _opts("To do", "In progress", "Done")},
            "Project": {"select": {}},
            "Goal": {
                "relation": {
                    "data_source_id": ds.get("goals", ""),
                    "dual_property": {"synced_property_name": "Tasks"},
                }
            },
            **source,
        },
        "journal": {
            "Name": {"title": {}},
            "Date": {"date": {}},
            "Type": {"select": _opts("Diary", "Reflection", "Experience", "Lesson")},
            "Tags": {"multi_select": {}},
            **source,
        },
        "habits": {
            "Name": {"title": {}},
            "Frequency": {"rich_text": {}},
            "Active": {"checkbox": {}},
            "Goal": {
                "relation": {
                    "data_source_id": ds.get("goals", ""),
                    "dual_property": {"synced_property_name": "Habits"},
                }
            },
            **source,
        },
        "habit_log": {
            "Name": {"title": {}},
            "Date": {"date": {}},
            "Habit": {
                "relation": {
                    "data_source_id": ds.get("habits", ""),
                    "dual_property": {"synced_property_name": "Log"},
                }
            },
            "Notes": {"rich_text": {}},
            **source,
        },
        "ideas": {
            "Name": {"title": {}},
            "Type": {"select": _opts("Idea", "Memory", "Insight")},
            "Details": {"rich_text": {}},
            "Tags": {"multi_select": {}},
            **source,
        },
    }


# Creation order matters: relations need their target data source to exist.
DATABASES: list[tuple[str, str, str]] = [
    ("inbox", "Inbox", "📥"),
    ("goals", "Goals", "🎯"),
    ("tasks", "Tasks", "✅"),
    ("journal", "Journal", "📓"),
    ("habits", "Habits", "🔁"),
    ("habit_log", "Habit Log", "📅"),
    ("ideas", "Ideas & Memories", "💡"),
]

ROOT_INTRO = (
    "Alfred files everything you capture into these databases. "
    "Edit anything here directly; Notion is the source of truth.\n"
)


async def _create_root_page(client: NotionClient) -> dict:
    body = {
        "icon": {"type": "emoji", "emoji": "🎩"},
        "properties": {"title": title("Alfred")},
        "markdown": ROOT_INTRO,
        "markdown_version": "v2",
    }
    try:
        return await client.create_page({"parent": {"type": "workspace", "workspace": True}, **body})
    except NotionError as e:
        log.info("Workspace-level page not allowed (%s); using a shared page", e.status)
    pages = (await client.search_pages()).get("results", [])
    if not pages:
        raise NotionError(
            "Alfred can't see any Notion pages. Reconnect and share at least one page with Alfred."
        )
    # Prefer a top-level page the user shared.
    pages.sort(key=lambda p: p.get("parent", {}).get("type") != "workspace")
    return await client.create_page({"parent": {"type": "page_id", "page_id": pages[0]["id"]}, **body})


async def setup_workspace(client: NotionClient) -> tuple[str, str | None, dict[str, str]]:
    """Creates the Alfred page and its databases. Returns (root id, root url, data source ids)."""
    root = await _create_root_page(client)
    ds: dict[str, str] = {}
    for key, name, emoji in DATABASES:
        db = await client.create_database(
            {
                "parent": {"type": "page_id", "page_id": root["id"]},
                "title": rich_text(name),
                "icon": {"type": "emoji", "emoji": emoji},
                "initial_data_source": {"properties": _schemas(ds)[key]},
            }
        )
        sources = db.get("data_sources") or (await client.get_database(db["id"])).get("data_sources", [])
        if not sources:
            raise NotionError(f"Notion did not return a data source for {name}")
        ds[key] = sources[0]["id"]
    return root["id"], root.get("url"), ds


# ---------------------------------------------------------------- context for the AI


async def fetch_context(client: NotionClient, ds: dict[str, str]) -> dict:
    """Open tasks, active goals and habits, so Alfred can connect and deduplicate."""

    async def q(key: str, body: dict) -> list[dict]:
        if key not in ds:
            return []
        try:
            return (await client.query(ds[key], {"page_size": 50, **body})).get("results", [])
        except NotionError as e:
            log.warning("Context query for %s failed: %s", key, e)
            return []

    recent = [{"timestamp": "last_edited_time", "direction": "descending"}]
    tasks, goals, habits = await asyncio.gather(
        q("tasks", {"filter": {"property": "Status", "select": {"does_not_equal": "Done"}}, "sorts": recent}),
        q("goals", {"filter": {"property": "Status", "select": {"equals": "Active"}}, "sorts": recent}),
        q("habits", {"filter": {"property": "Active", "checkbox": {"equals": True}}, "sorts": recent}),
    )

    def due(page: dict) -> str | None:
        d = page.get("properties", {}).get("Due", {}).get("date")
        return d.get("start") if d else None

    return {
        "open_tasks": [{"id": p["id"], "title": plain_title(p), "due": due(p)} for p in tasks],
        "active_goals": [{"id": p["id"], "title": plain_title(p)} for p in goals],
        "habits": [{"id": p["id"], "title": plain_title(p)} for p in habits],
    }


# ---------------------------------------------------------------- writing records

PRIORITY = {"high": "High", "medium": "Medium", "low": "Low"}
HORIZON = {"short_term": "Short-term", "long_term": "Long-term"}
JOURNAL_TYPE = {"reflection": "Reflection", "observation": "Experience"}


def _item_page(item: ReviewItem, ds: dict[str, str], inbox_id: str, today: str) -> tuple[str, dict] | None:
    """Returns (data source key, page body) for an item, or None for notes (they stay in the Inbox)."""
    src = {"Source": relation(inbox_id)}
    tags = {"multi_select": [{"name": t[:100]} for t in item.tags[:10]]}
    if item.kind == "task":
        props = {
            "Name": title(item.title),
            "Description": {"rich_text": rich_text(item.details)},
            "Priority": select(PRIORITY.get(item.priority or "")),
            "Due": date_prop(item.due_date),
            "Status": select("To do"),
            "Project": select(item.project),
            "Goal": relation(item.related_goal_id),
            **src,
        }
        key = "tasks"
    elif item.kind == "goal":
        props = {
            "Name": title(item.title),
            "Horizon": select(HORIZON.get(item.horizon or "")),
            "Status": select("Active"),
            "Target Date": date_prop(item.due_date),
            "Progress": {"number": 0},
            **src,
        }
        key = "goals"
    elif item.kind == "habit":
        props = {
            "Name": title(item.title),
            "Frequency": {"rich_text": rich_text(item.frequency or "")},
            "Active": {"checkbox": True},
            "Goal": relation(item.related_goal_id),
            **src,
        }
        key = "habits"
    elif item.kind == "habit_checkin":
        props = {
            "Name": title(item.title),
            "Date": date_prop(item.entry_date or today),
            "Habit": relation(item.related_habit_id),
            "Notes": {"rich_text": rich_text(item.details)},
            **src,
        }
        key = "habit_log"
    elif item.kind == "journal":
        props = {
            "Name": title(item.title),
            "Date": date_prop(item.entry_date or today),
            "Type": select(JOURNAL_TYPE.get(item.intent, "Diary")),
            "Tags": tags,
            **src,
        }
        key = "journal"
    elif item.kind in ("idea", "memory"):
        props = {
            "Name": title(item.title),
            "Type": select("Idea" if item.kind == "idea" else "Memory"),
            "Details": {"rich_text": rich_text(item.details)},
            "Tags": tags,
            **src,
        }
        key = "ideas"
    else:
        return None
    body: dict = {"parent": {"type": "data_source_id", "data_source_id": ds[key]}, "properties": props}
    if item.details and item.kind in ("journal", "goal", "habit"):
        body["markdown"] = item.details
        body["markdown_version"] = "v2"
    return key, body


def _inbox_markdown(capture: Capture, items: list[ReviewItem]) -> str:
    lines = ["## Original input", "", capture.raw_input, ""]
    if capture.answers:
        lines += ["## Your answers", ""] + [f"- {a}" for a in capture.answers] + [""]
    if capture.proposal:
        lines += ["## What Alfred understood", "", capture.proposal.summary, ""]
    lines += ["## Filed as", ""]
    for it in items:
        mark = "skipped" if it.action == "skip" else it.kind.replace("_", " ")
        lines.append(f"- **{mark}**: {it.title}")
    return "\n".join(lines)


async def save_capture(
    client: NotionClient, ds: dict[str, str], capture: Capture, items: list[ReviewItem]
) -> None:
    """Writes the Inbox entry (original input + processing history) and every confirmed item.

    Progress is recorded on `capture` (inbox_page_id, saved) as it goes, so a retry after a
    partial failure does not create duplicates.
    """
    today = date.today().isoformat()
    to_create = [i for i in items if i.action == "create"]
    only_notes = all(i.kind == "note" for i in to_create)
    heading = to_create[0].title if len(to_create) == 1 else capture.raw_input[:80]

    if not capture.inbox_page_id:
        inbox = await client.create_page(
            {
                "parent": {"type": "data_source_id", "data_source_id": ds["inbox"]},
                "properties": {
                    "Name": title(heading or "Capture"),
                    "Original Input": {"rich_text": rich_text(capture.raw_input)},
                    "Alfred Summary": {
                        "rich_text": rich_text(capture.proposal.summary if capture.proposal else "")
                    },
                    "Input": select("Voice" if capture.source == "voice" else "Text"),
                    "Status": select("Note" if only_notes else "Processed"),
                    "Captured": date_prop(capture.created_at.date().isoformat()),
                },
                "markdown": _inbox_markdown(capture, items),
                "markdown_version": "v2",
            }
        )
        capture.inbox_page_id = inbox["id"]

    done = {(r.kind, r.title) for r in capture.saved}
    for item in to_create:
        if (item.kind, item.title) in done:
            continue
        spec = _item_page(item, ds, capture.inbox_page_id, today)
        if spec is None:
            capture.saved.append(SavedRecord(kind="note", title=item.title, page_id=capture.inbox_page_id))
            continue
        page = await client.create_page(spec[1])
        capture.saved.append(
            SavedRecord(kind=item.kind, title=item.title, page_id=page["id"], url=page.get("url"))
        )
