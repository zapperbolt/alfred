"""Resolves the calling user from a Supabase access token."""

import time

import httpx
from fastapi import Header, HTTPException

from .config import get_settings

_CACHE_TTL = 60.0
_cache: dict[str, tuple[str, float]] = {}


async def _verify_with_supabase(token: str) -> str | None:
    s = get_settings()
    if not s.supabase_url:
        return None
    async with httpx.AsyncClient(timeout=10) as http:
        r = await http.get(
            f"{s.supabase_url.rstrip('/')}/auth/v1/user",
            headers={"apikey": s.supabase_anon_key, "Authorization": f"Bearer {token}"},
        )
    if r.status_code != 200:
        return None
    return r.json().get("id")


async def current_user(authorization: str | None = Header(default=None)) -> str:
    s = get_settings()
    if not authorization or not authorization.lower().startswith("bearer "):
        if s.is_dev and s.dev_user_id:
            return s.dev_user_id
        raise HTTPException(401, "Sign in required")
    token = authorization.split(" ", 1)[1].strip()

    now = time.monotonic()
    hit = _cache.get(token)
    if hit and hit[1] > now:
        return hit[0]
    user_id = await _verify_with_supabase(token)
    if not user_id:
        raise HTTPException(401, "Invalid or expired session")
    if len(_cache) > 1000:
        _cache.clear()
    _cache[token] = (user_id, now + _CACHE_TTL)
    return user_id
