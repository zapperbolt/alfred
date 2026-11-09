"""Operational storage: captures, Notion connections, OAuth state.

Postgres (Supabase) in production; an in-memory store for local development and tests.
Organised personal data lives in Notion, not here.
"""

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Protocol

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import AsyncConnectionPool

from .models import Capture, NotionConnection

OAUTH_STATE_TTL = timedelta(minutes=15)


def _now() -> datetime:
    return datetime.now(UTC)


class Store(Protocol):
    async def create_capture(self, user_id: str, source: str, raw_input: str, timezone: str) -> Capture: ...
    async def get_capture(self, user_id: str, capture_id: str) -> Capture | None: ...
    async def list_captures(self, user_id: str, limit: int = 20) -> list[Capture]: ...
    async def update_capture(self, capture: Capture) -> Capture: ...
    async def get_connection(self, user_id: str) -> NotionConnection | None: ...
    async def save_connection(self, conn: NotionConnection) -> None: ...
    async def delete_connection(self, user_id: str) -> None: ...
    async def create_oauth_state(self, user_id: str, prefix: str = "") -> str: ...
    async def consume_oauth_state(self, state: str) -> str | None: ...


def _new_capture(user_id: str, source: str, raw_input: str, timezone: str) -> Capture:
    now = _now()
    return Capture(
        id=str(uuid.uuid4()),
        user_id=user_id,
        source=source,
        raw_input=raw_input,
        timezone=timezone,
        status="processing",
        created_at=now,
        updated_at=now,
    )


class MemoryStore:
    def __init__(self) -> None:
        self.captures: dict[str, Capture] = {}
        self.connections: dict[str, NotionConnection] = {}
        self.states: dict[str, tuple[str, datetime]] = {}

    async def create_capture(self, user_id, source, raw_input, timezone):
        c = _new_capture(user_id, source, raw_input, timezone)
        self.captures[c.id] = c
        return c.model_copy(deep=True)

    async def get_capture(self, user_id, capture_id):
        c = self.captures.get(capture_id)
        return c.model_copy(deep=True) if c and c.user_id == user_id else None

    async def list_captures(self, user_id, limit=20):
        rows = [c for c in self.captures.values() if c.user_id == user_id and c.status != "discarded"]
        rows.sort(key=lambda c: c.created_at, reverse=True)
        return [c.model_copy(deep=True) for c in rows[:limit]]

    async def update_capture(self, capture):
        capture.updated_at = _now()
        self.captures[capture.id] = capture.model_copy(deep=True)
        return capture

    async def get_connection(self, user_id):
        return self.connections.get(user_id)

    async def save_connection(self, conn):
        self.connections[conn.user_id] = conn

    async def delete_connection(self, user_id):
        self.connections.pop(user_id, None)

    async def create_oauth_state(self, user_id, prefix=""):
        state = prefix + secrets.token_urlsafe(32)
        self.states[state] = (user_id, _now())
        return state

    async def consume_oauth_state(self, state):
        entry = self.states.pop(state, None)
        if not entry or _now() - entry[1] > OAUTH_STATE_TTL:
            return None
        return entry[0]


_CAPTURE_COLS = (
    "id, user_id, source, raw_input, timezone, status, proposal, answers, saved, "
    "inbox_page_id, error, created_at, updated_at"
)


def _row_to_capture(row: dict) -> Capture:
    row = dict(row)
    row["id"] = str(row["id"])
    row["user_id"] = str(row["user_id"])
    return Capture.model_validate(row)


class PostgresStore:
    def __init__(self, database_url: str) -> None:
        # prepare_threshold=None: Supabase's transaction pooler does not support prepared statements.
        self.pool = AsyncConnectionPool(
            database_url,
            open=False,
            kwargs={"row_factory": dict_row, "prepare_threshold": None},
        )

    async def open(self) -> None:
        await self.pool.open()

    async def close(self) -> None:
        await self.pool.close()

    async def create_capture(self, user_id, source, raw_input, timezone):
        c = _new_capture(user_id, source, raw_input, timezone)
        async with self.pool.connection() as conn:
            await conn.execute(
                "insert into captures (id, user_id, source, raw_input, timezone, status, created_at, updated_at)"
                " values (%s, %s, %s, %s, %s, %s, %s, %s)",
                (c.id, user_id, source, raw_input, timezone, c.status, c.created_at, c.updated_at),
            )
        return c

    async def get_capture(self, user_id, capture_id):
        async with self.pool.connection() as conn:
            cur = await conn.execute(
                f"select {_CAPTURE_COLS} from captures where id = %s and user_id = %s",
                (capture_id, user_id),
            )
            row = await cur.fetchone()
        return _row_to_capture(row) if row else None

    async def list_captures(self, user_id, limit=20):
        async with self.pool.connection() as conn:
            cur = await conn.execute(
                f"select {_CAPTURE_COLS} from captures where user_id = %s and status <> 'discarded'"
                " order by created_at desc limit %s",
                (user_id, limit),
            )
            rows = await cur.fetchall()
        return [_row_to_capture(r) for r in rows]

    async def update_capture(self, capture):
        capture.updated_at = _now()
        async with self.pool.connection() as conn:
            await conn.execute(
                "update captures set status=%s, proposal=%s, answers=%s, saved=%s,"
                " inbox_page_id=%s, error=%s, updated_at=%s where id=%s and user_id=%s",
                (
                    capture.status,
                    Jsonb(capture.proposal.model_dump()) if capture.proposal else None,
                    Jsonb(capture.answers),
                    Jsonb([s.model_dump() for s in capture.saved]),
                    capture.inbox_page_id,
                    capture.error,
                    capture.updated_at,
                    capture.id,
                    capture.user_id,
                ),
            )
        return capture

    async def get_connection(self, user_id):
        async with self.pool.connection() as conn:
            cur = await conn.execute("select * from notion_connections where user_id = %s", (user_id,))
            row = await cur.fetchone()
        if not row:
            return None
        row = dict(row)
        row["user_id"] = str(row["user_id"])
        return NotionConnection.model_validate(row)

    async def save_connection(self, c):
        async with self.pool.connection() as conn:
            await conn.execute(
                "insert into notion_connections (user_id, access_token_enc, refresh_token_enc, workspace_id,"
                " workspace_name, bot_id, root_page_id, root_page_url, data_sources, updated_at)"
                " values (%s,%s,%s,%s,%s,%s,%s,%s,%s, now())"
                " on conflict (user_id) do update set access_token_enc=excluded.access_token_enc,"
                " refresh_token_enc=excluded.refresh_token_enc, workspace_id=excluded.workspace_id,"
                " workspace_name=excluded.workspace_name, bot_id=excluded.bot_id,"
                " root_page_id=excluded.root_page_id, root_page_url=excluded.root_page_url,"
                " data_sources=excluded.data_sources, updated_at=now()",
                (
                    c.user_id,
                    c.access_token_enc,
                    c.refresh_token_enc,
                    c.workspace_id,
                    c.workspace_name,
                    c.bot_id,
                    c.root_page_id,
                    c.root_page_url,
                    Jsonb(c.data_sources),
                ),
            )

    async def delete_connection(self, user_id):
        async with self.pool.connection() as conn:
            await conn.execute("delete from notion_connections where user_id = %s", (user_id,))

    async def create_oauth_state(self, user_id, prefix=""):
        state = prefix + secrets.token_urlsafe(32)
        async with self.pool.connection() as conn:
            await conn.execute(
                "insert into oauth_states (state, user_id) values (%s, %s)", (state, user_id)
            )
        return state

    async def consume_oauth_state(self, state):
        async with self.pool.connection() as conn:
            cur = await conn.execute(
                "delete from oauth_states where state = %s and created_at > now() - interval '15 minutes'"
                " returning user_id",
                (state,),
            )
            row = await cur.fetchone()
        return str(row["user_id"]) if row else None
