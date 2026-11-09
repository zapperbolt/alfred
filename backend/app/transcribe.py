"""Speech-to-text through OpenAI's transcription endpoint."""

import httpx

from .config import get_settings

MAX_AUDIO_BYTES = 25 * 1024 * 1024  # provider limit


class TranscriptionError(Exception):
    pass


def available() -> bool:
    return bool(get_settings().openai_api_key)


async def transcribe(audio: bytes, filename: str, content_type: str) -> str:
    s = get_settings()
    if not s.openai_api_key:
        raise TranscriptionError("Server transcription is not configured")
    if len(audio) > MAX_AUDIO_BYTES:
        raise TranscriptionError("Recording is too long")
    async with httpx.AsyncClient(timeout=120) as http:
        r = await http.post(
            "https://api.openai.com/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {s.openai_api_key}"},
            data={"model": s.transcription_model, "response_format": "json"},
            files={"file": (filename, audio, content_type)},
        )
    if r.status_code != 200:
        raise TranscriptionError(f"Transcription failed ({r.status_code})")
    return (r.json().get("text") or "").strip()
