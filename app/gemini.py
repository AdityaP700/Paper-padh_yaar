"""Cached Gemini text generation client for natural storytelling scripts.

Uses GOOGLE_API_KEY and GEMINI_MODEL from .env (default: gemini-2.5-flash).
Cached permanently on disk under data/_cache/gemini/ so the same input never pays twice.
"""

from __future__ import annotations

import hashlib
import json
import urllib.request

from app.config import CACHE, env

BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"


def _hash(data) -> str:
    raw = json.dumps(data, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:24]


def available() -> bool:
    return bool(env("GOOGLE_API_KEY"))


def chat(
    system_prompt: str,
    user_prompt: str,
    model: str | None = None,
    temperature: float = 0.55,
    max_tokens: int = 1024,
    cache_tag: str = "",
) -> str:
    """One Gemini generateContent call. Returns text. Cached by exact input + cache_tag."""
    api_key = env("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError("GOOGLE_API_KEY not set")
    # Default to gemini-2.5-flash (or GEMINI_SCRIPT_MODEL / GEMINI_MODEL if configured).
    m = model or env("GEMINI_SCRIPT_MODEL") or env("GEMINI_MODEL", "gemini-2.5-flash")
    # Avoid invalid/preview model names if .env had an old placeholder
    if m == "gemini-3.1-flash-lite":
        m = "gemini-2.5-flash"

    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_tokens,
        },
    }
    folder = CACHE / "gemini"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{_hash({'model': m, 'payload': payload, 'tag': cache_tag})}.json"
    if path.exists():
        resp = json.loads(path.read_text(encoding="utf-8"))
    else:
        url = f"{BASE_URL}/{m}:generateContent?key={api_key}"
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=45) as r:
            resp = json.loads(r.read().decode("utf-8"))
        path.write_text(json.dumps(resp, ensure_ascii=False), encoding="utf-8")

    candidates = resp.get("candidates") or []
    if not candidates:
        raise RuntimeError("Empty Gemini response")
    parts = candidates[0].get("content", {}).get("parts") or []
    text = "".join(str(p.get("text") or "") for p in parts).strip()
    if not text:
        raise RuntimeError("Blank Gemini text")
    return text
