"""Turns a brain dump into structured items with Claude."""

import json
import logging
from datetime import datetime
from typing import Protocol
from zoneinfo import ZoneInfo

import anthropic

from .config import get_settings
from .models import Extraction

log = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are Alfred, a personal assistant that files the user's spoken or typed \
thoughts into their Notion second brain. Read the input and decide what it actually contains.

Kinds you can produce:
- task: something the user has to do. Resolve relative deadlines ("by Friday", "tomorrow") to an \
ISO date using the current date you are given. Infer priority only when the wording signals it.
- goal: an outcome the user wants over time ("I want to get to 10% body fat"). short_term is \
roughly within three months; long_term is beyond.
- habit: a recurring behaviour the user wants to build ("gym four times a week"). Put the cadence \
in frequency. If it serves an existing goal, set related_goal_id.
- habit_checkin: the user reports doing an existing habit ("went to the gym today"). Only when \
the habit exists in the context; set related_habit_id and entry_date.
- journal: how the day went, feelings, experiences, reflections, lessons.
- idea: a new idea, project concept or creative thought.
- memory: a fact worth remembering (a person's birthday, a preference, a useful insight).
- note: anything that does not clearly fit. Do not force a category; a passing thought is fine \
as a note.

Rules:
- One input can hold several items, or just one. Do not invent items the user did not say.
- Keep titles short and in the user's own words. Put extra context in details.
- intent records whether it is a commitment, a passing thought, an observation, a reflection or \
reference information. A vague "I should maybe..." is a passing_thought, not a commitment; \
file it as a note or idea, not a task, unless the user commits.
- Use the existing records in the context to connect and deduplicate: if an item restates an \
existing task, goal or habit, set duplicate_of_id to that record's id. Only use ids that appear \
in the context.
- Ask a clarifying_question only when a wrong guess would file something incorrectly (an unclear \
deadline, an ambiguous habit). Otherwise null; still return your best-guess items.
- summary is one or two plain sentences telling the user what you will save. Address them as "you".
- Fields that do not apply to a kind are null (tags may be an empty list)."""


class Extractor(Protocol):
    async def extract(
        self, raw_input: str, timezone: str, context: dict, answers: list[str]
    ) -> Extraction: ...


class ExtractionError(Exception):
    pass


def build_user_message(raw_input: str, timezone: str, context: dict, answers: list[str]) -> str:
    try:
        tz = ZoneInfo(timezone)
    except Exception:
        tz = ZoneInfo("UTC")
    now = datetime.now(tz)
    parts = [
        f"Current date/time: {now.strftime('%A %Y-%m-%d %H:%M')} ({tz.key})",
        "Existing records in the user's Notion (for connecting and deduplicating):",
        json.dumps(context, ensure_ascii=False, indent=1) if context else "(none)",
        "<input>",
        raw_input,
        "</input>",
    ]
    if answers:
        parts.append("The user answered your clarifying question(s):")
        parts.extend(f"- {a}" for a in answers)
    return "\n\n".join(parts)


class ClaudeExtractor:
    def __init__(self) -> None:
        self.settings = get_settings()
        self.client = anthropic.AsyncAnthropic(api_key=self.settings.anthropic_api_key or None)

    async def extract(
        self, raw_input: str, timezone: str, context: dict, answers: list[str]
    ) -> Extraction:
        try:
            response = await self.client.beta.messages.parse(
                model=self.settings.alfred_model,
                max_tokens=16000,
                system=SYSTEM_PROMPT,
                messages=[
                    {
                        "role": "user",
                        "content": build_user_message(raw_input, timezone, context, answers),
                    }
                ],
                output_format=Extraction,
                output_config={"effort": self.settings.alfred_effort},
                # On a safety decline, the API retries on a fallback model inside the same call.
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
        except anthropic.RateLimitError as e:
            raise ExtractionError("Alfred is rate limited right now. Try again shortly.") from e
        except anthropic.APIStatusError as e:
            log.exception("Claude API error %s", e.status_code)
            raise ExtractionError(f"AI processing failed ({e.status_code}).") from e
        except anthropic.APIConnectionError as e:
            raise ExtractionError("Could not reach the AI service.") from e

        if response.stop_reason == "refusal":
            raise ExtractionError("The AI declined to process this input.")
        if response.stop_reason == "max_tokens" or response.parsed_output is None:
            raise ExtractionError("The AI response was incomplete.")
        return response.parsed_output
