"""Shared data shapes. `Extraction` doubles as Claude's structured-output schema."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

Kind = Literal["task", "journal", "goal", "habit", "habit_checkin", "idea", "memory", "note"]
Intent = Literal["commitment", "passing_thought", "observation", "reflection", "reference"]
Priority = Literal["high", "medium", "low"]
Horizon = Literal["short_term", "long_term"]

CaptureStatus = Literal["processing", "needs_review", "saving", "saved", "failed", "discarded"]


class ExtractedItem(BaseModel):
    kind: Kind
    title: str = Field(description="Short, clean title in the user's voice.")
    details: str = Field(description="Supporting detail; empty string if none.")
    intent: Intent
    due_date: str | None = Field(description="ISO date YYYY-MM-DD for tasks/goals, else null.")
    priority: Priority | None
    project: str | None = Field(description="Related project name for tasks, else null.")
    horizon: Horizon | None = Field(description="Goals only.")
    frequency: str | None = Field(description="Habits only, e.g. '4x per week'.")
    entry_date: str | None = Field(description="Journal/check-in date YYYY-MM-DD, else null.")
    tags: list[str]
    related_goal_id: str | None = Field(description="ID of an existing goal this connects to, else null.")
    related_habit_id: str | None = Field(description="habit_checkin only: ID of the existing habit.")
    duplicate_of_id: str | None = Field(description="ID of an existing record this duplicates, else null.")


class Extraction(BaseModel):
    summary: str = Field(description="One or two sentences saying what Alfred understood.")
    items: list[ExtractedItem]
    clarifying_question: str | None = Field(
        description="Ask only when a wrong guess would file something incorrectly; else null."
    )


class ReviewItem(ExtractedItem):
    """An item as the user confirms it (edited or not)."""

    action: Literal["create", "skip"] = "create"


class SavedRecord(BaseModel):
    kind: str
    title: str
    page_id: str
    url: str | None = None


class Capture(BaseModel):
    id: str
    user_id: str
    source: Literal["voice", "text"]
    raw_input: str
    timezone: str
    status: CaptureStatus
    proposal: Extraction | None = None
    answers: list[str] = []
    saved: list[SavedRecord] = []
    inbox_page_id: str | None = None
    error: str | None = None
    created_at: datetime
    updated_at: datetime


class NotionConnection(BaseModel):
    user_id: str
    access_token_enc: str
    refresh_token_enc: str | None = None
    workspace_id: str
    workspace_name: str | None = None
    bot_id: str
    root_page_id: str | None = None
    root_page_url: str | None = None
    # name -> data source id, e.g. {"tasks": "...", "inbox": "..."}
    data_sources: dict[str, str] = {}
