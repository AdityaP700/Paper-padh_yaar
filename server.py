"""Serve the player, live PDF/arXiv ingestion, claims guess tracking, and "ask a doubt" API.

    python server.py            then open http://localhost:8000

The Sarvam key stays on this server. Money guard caps paid actions per visitor per hour
and for everyone together per day. Counts are kept in memory and reset on restart.
"""

import base64
import hashlib
import io
import json
import os
import re
import threading
import time
import urllib.request
import uuid
import wave
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from app import doubt, sarvam
from app.config import DATA, ROOT, env, paper_dir
from app.languages import (
    LANG_PROFILES,
    SUPPORTED_READ_LANGS,
    detect_lang_from_region,
    get_lang_profile,
    prosody_for,
)
from app.language_qa import detect_audio_artifacts, lint_naturalness, prism_naturalness
from app.speakable import problems as speakable_problems

FRONTEND_OUT = ROOT / "frontend" / "out"
WEB = ROOT / "web"

MAX_PER_HOUR = int(env("ASK_PER_HOUR", "15"))
MAX_PER_DAY = int(env("ASK_PER_DAY", "150"))
INGEST_PER_HOUR = int(env("INGEST_PER_HOUR", "10"))
INGEST_PER_DAY = int(env("INGEST_PER_DAY", "50"))
GUESS_PER_HOUR = int(env("GUESS_PER_HOUR", "120"))

MAX_BODY = 2_000_000
MAX_INGEST_BODY = 16 * 1024 * 1024
MAX_GUESS_BODY = 4_096
MAX_DOWNLOAD_BYTES = 32 * 1024 * 1024
MAX_INGEST_PAGES = 10

TYPES = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4", "audio/wav": "wav"}
GUESS_LEVELS = ("pakka", "lagta_hai", "proof_kahan")

PAPER_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,80}$")
CLAIM_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,40}$")
ARXIV_ID_RE = re.compile(r"^\d{4}\.\d{4,5}(v\d+)?$")
ARXIV_URL_RE = re.compile(r"^https?://(?:www\.)?arxiv\.org/(?:abs|pdf)/([^/?#]+?)(?:\.pdf)?(?:[?#].*)?$", re.I)
RANGE_RE = re.compile(r"bytes=(\d+)-(\d*)")

lock = threading.Lock()
visits, day = {}, []

ingest_lock = threading.Lock()
ingest_visits, ingest_day = {}, []

guess_lock = threading.Lock()
guess_visits = {}
guess_file_lock = threading.Lock()

jobs_lock = threading.Lock()
JOBS = {}
ACTIVE_PAPER_JOBS = {}  # paper_id -> job_id while queued/running


def allowed(who, now=None):
    """Count one paid Q&A action. False when this visitor, or everyone today, is over the cap."""
    now = now or time.time()
    with lock:
        day[:] = [t for t in day if now - t < 86400]
        mine = [t for t in visits.get(who, []) if now - t < 3600]
        ok = len(day) < MAX_PER_DAY and len(mine) < MAX_PER_HOUR
        if ok:
            day.append(now)
            mine.append(now)
        visits[who] = mine
        return ok


def ingest_allowed(who, now=None):
    """Count one live paper ingestion job against its own hourly/daily cap."""
    now = now or time.time()
    with ingest_lock:
        ingest_day[:] = [t for t in ingest_day if now - t < 86400]
        mine = [t for t in ingest_visits.get(who, []) if now - t < 3600]
        ok = len(ingest_day) < INGEST_PER_DAY and len(mine) < INGEST_PER_HOUR
        if ok:
            ingest_day.append(now)
            mine.append(now)
        ingest_visits[who] = mine
        return ok


def guess_allowed(who, now=None):
    """Separate per-visitor hourly rate limit for anonymized certainty guesses."""
    now = now or time.time()
    with guess_lock:
        mine = [t for t in guess_visits.get(who, []) if now - t < 3600]
        ok = len(mine) < GUESS_PER_HOUR
        if ok:
            mine.append(now)
        guess_visits[who] = mine
        return ok


def field(body, name, limit, required=True):
    value = body.get(name, "")
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        raise ValueError(name)
    return " ".join(value.split())


def parse_arxiv_id(raw: str) -> str:
    """Extract and validate an arXiv ID from a bare ID or arxiv.org URL."""
    if not isinstance(raw, str):
        raise ValueError("arxiv")
    s = raw.strip()
    if s.lower().startswith("arxiv:"):
        s = s[6:].strip()
    m = ARXIV_URL_RE.match(s)
    if m:
        s = m.group(1).strip()
    if not ARXIV_ID_RE.fullmatch(s):
        raise ValueError("arxiv")
    return s


def slugify_filename(filename: str, content_bytes: bytes) -> str:
    stem = Path(filename).stem.lower()
    slug = re.sub(r"[^a-z0-9]+", "_", stem).strip("_")[:32] or "paper"
    short_hash = hashlib.sha256(content_bytes).hexdigest()[:8]
    return f"{slug}_{short_hash}"


def static_root() -> str:
    return str(FRONTEND_OUT if FRONTEND_OUT.is_dir() else WEB)


def _read_paper_summary(paper_json: Path, paper_id: str, base: str, live: bool):
    try:
        doc = json.loads(paper_json.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(doc, dict):
        return None
    pieces = doc.get("pieces")
    ideas = len(pieces) if isinstance(pieces, list) else 0
    title = doc.get("title") if isinstance(doc.get("title"), str) and doc.get("title").strip() else paper_id
    return {"id": paper_id, "title": title, "ideas": ideas, "base": base, "live": live}


def list_papers() -> list[dict]:
    """Scan static frontend papers directories and live data/*/export/paper.json."""
    by_id = {}
    for papers_dir in (ROOT / "frontend" / "public" / "papers", FRONTEND_OUT / "papers"):
        if not papers_dir.is_dir():
            continue
        for entry in sorted(papers_dir.iterdir()):
            if not entry.is_dir() or not PAPER_ID_RE.fullmatch(entry.name):
                continue
            pjson = entry / "paper.json"
            if pjson.is_file():
                item = _read_paper_summary(pjson, entry.name, f"/papers/{entry.name}/", False)
                if item:
                    by_id[entry.name] = item

    if DATA.is_dir():
        for pjson in sorted(DATA.glob("*/export/paper.json")):
            pid = pjson.parent.parent.name
            if pid.startswith("_") or not PAPER_ID_RE.fullmatch(pid):
                continue
            item = _read_paper_summary(pjson, pid, f"/live/{pid}/", True)
            if item:
                by_id[pid] = item

    return list(by_id.values())


CURATED_WEEKEND_PICKS = [
    {
        "arxiv_id": "2106.09685",
        "title": "LoRA: Low-Rank Adaptation of Large Language Models",
        "hook": "10,000x kam trainable parameters — poora model freeze karke chhote adapter seekho.",
        "tag": "Weekend Classic · Ready Now",
        "paper_key": "lora",
    },
    {
        "arxiv_id": "2201.11903",
        "title": "Chain-of-Thought Prompting Elicits Reasoning in Large Language Models",
        "hook": "Seedha answer mat maango — pehle steps likhwao, accuracy jump kar jaati hai.",
        "tag": "Weekend Classic · Ready Now",
        "paper_key": "cot",
    },
    {
        "arxiv_id": "2501.12948",
        "title": "DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via RL",
        "hook": "Pure reinforcement learning se reasoning khud ubhar kar aayi — bina supervised warmup ke.",
        "tag": "Trending · 1-Click Audio",
    },
    {
        "arxiv_id": "2205.14135",
        "title": "FlashAttention: Fast and Memory-Efficient Exact Attention",
        "hook": "Exact wahi attention, par GPU memory tiling se 4x tez.",
        "tag": "Weekend Classic · 1-Click Audio",
    },
]


def _get_trending_papers(refresh: bool = False) -> dict:
    """Sync trending arXiv papers from HuggingFace Daily Papers (6h disk cache + curated fallback)."""
    cache_path = DATA / "_cache" / "trending.json"
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    if not refresh and cache_path.is_file():
        try:
            cached = json.loads(cache_path.read_text(encoding="utf-8"))
            if time.time() - cached.get("synced_at", 0) < 6 * 3600 and cached.get("picks"):
                return cached
        except (OSError, ValueError):
            pass

    live_picks = []
    source = "curated"
    try:
        req = urllib.request.Request(
            "https://huggingface.co/api/daily_papers?limit=6",
            headers={"User-Agent": "PaperPadhYaar/1.0"},
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            items = json.loads(resp.read().decode("utf-8"))
        if isinstance(items, list):
            for entry in items:
                paper = entry.get("paper") if isinstance(entry, dict) else None
                if not isinstance(paper, dict):
                    continue
                aid = str(paper.get("id") or "").strip()
                title = str(paper.get("title") or "").strip()
                summary = str(paper.get("ai_summary") or paper.get("summary") or "").strip()
                upvotes = paper.get("upvotes")
                if not aid or not title:
                    continue
                first_sent = summary.split(". ")[0].strip()
                if len(first_sent) > 130:
                    first_sent = first_sent[:127].rstrip() + "..."
                hook = first_sent or "Fresh trending paper — 1 click mein 5-minute Hinglish audio suno."
                tag = f"Live Trending · {upvotes} upvotes" if isinstance(upvotes, int) and upvotes > 0 else "Live Trending · arXiv"
                live_picks.append({
                    "arxiv_id": aid,
                    "title": title,
                    "hook": hook,
                    "tag": tag,
                    "upvotes": upvotes if isinstance(upvotes, int) else None,
                })
            if live_picks:
                source = "huggingface_daily_papers"
    except Exception:
        pass

    # Put 2 instant-ready weekend classics first, then live synced trending papers (deduped by arxiv_id).
    seen = set()
    picks = []
    for p in CURATED_WEEKEND_PICKS[:2] + live_picks + CURATED_WEEKEND_PICKS[2:]:
        aid = p["arxiv_id"]
        if aid in seen:
            continue
        seen.add(aid)
        picks.append(p)
        if len(picks) >= 8:
            break

    payload = {"synced_at": int(time.time()), "source": source, "picks": picks}
    try:
        cache_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    except OSError:
        pass
    return payload


PODCAST_LANGS = {
    "en-IN": ("Hinglish (simple Indian English with light Hindi in Devanagari)", "en-IN"),
    "hi-IN": ("conversational Hindi (Devanagari script, keep technical ML terms in English)", "hi-IN"),
    "ta-IN": ("conversational Tamil (Tamil script, keep technical ML terms in English)", "ta-IN"),
    "te-IN": ("conversational Telugu (Telugu script, keep technical ML terms in English)", "te-IN"),
    "bn-IN": ("conversational Bengali (Bengali script, keep technical ML terms in English)", "bn-IN"),
    "mr-IN": ("conversational Marathi (Devanagari script, keep technical ML terms in English)", "mr-IN"),
}


def _stitch_wavs(wav_list: list[bytes], pause_ms: int = 220) -> bytes:
    """Concatenate mono/stereo PCM WAV byte blobs with a short natural pause between turns."""
    out = io.BytesIO()
    params = None
    frames = []
    for raw in wav_list:
        with wave.open(io.BytesIO(raw), "rb") as w:
            if params is None:
                params = w.getparams()
            frames.append(w.readframes(w.getnframes()))
    if params is None:
        raise ValueError("empty audio")
    silence_frames = int(params.framerate * (pause_ms / 1000.0)) * params.nchannels * params.sampwidth
    silence = b"\x00" * silence_frames
    with wave.open(out, "wb") as w:
        w.setparams(params)
        for idx, chunk in enumerate(frames):
            if idx > 0:
                w.writeframes(silence)
            w.writeframes(chunk)
    return out.getvalue()


def _generate_podcast(title: str, section: str, text: str, lang: str = "en-IN") -> dict:
    """NotebookLM-style 2-host (Aparna + Shubh) discussion powered by Sarvam 105B + Sarvam TTS."""
    lang_desc, lang_code = PODCAST_LANGS.get(lang, PODCAST_LANGS["en-IN"])
    model = env("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    cache_key = hashlib.sha256(
        json.dumps({"v": 2, "title": title, "section": section, "text": text, "lang": lang_code, "model": model}, sort_keys=True).encode()
    ).hexdigest()[:20]
    cache_path = DATA / "_cache" / "podcast" / f"{cache_key}.json"
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    if cache_path.is_file():
        try:
            return json.loads(cache_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass

    sys_prompt = (
        "Write a lively 4-turn NotebookLM-style mini-podcast between two Indian friends discussing one research paper idea.\n"
        "Hosts: Aarya (curious student who asks the sharp doubt) and Shubh (warm senior who explains with a concrete everyday analogy).\n"
        f"Language: {lang_desc}. You MUST write in this exact language and script!\n"
        "Rules:\n"
        "- Exactly 4 turns alternating: Aarya, Shubh, Aarya, Shubh.\n"
        "- Each turn MUST be 1-2 short spoken sentences, strictly under 210 characters, NO markdown, NO symbols (= * / % [ ]), NO citations.\n"
        "- Stay strictly faithful to the given paper excerpt.\n"
        'Reply ONLY with valid JSON: {"turns":[{"name":"Aarya","text":"..."},{"name":"Shubh","text":"..."},{"name":"Aarya","text":"..."},{"name":"Shubh","text":"..."}]}'
    )
    user_prompt = f"Paper: {title}\nSection: {section}\nIdea: {text[:700]}"
    clean_turns = []
    for attempt in range(2):
        try:
            raw_reply = sarvam.chat(
                [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_prompt}],
                max_tokens=8000,
                temperature=0.4,
                cache_tag=f"pod-v3-{lang_code}-{attempt}",
            )
            m = re.search(r"\{.*\}", raw_reply, re.S)
            parsed = json.loads(m.group(0) if m else raw_reply)
            turns = parsed.get("turns") if isinstance(parsed, dict) else None
            if isinstance(turns, list):
                for i, t in enumerate(turns[:4]):
                    name = "Aarya" if i % 2 == 0 else "Shubh"
                    line = re.sub(r"[*_`#\[\]<>]", "", str(t.get("text") or "")).strip()[:240]
                    if line:
                        clean_turns.append({"name": name, "text": line})
            if len(clean_turns) >= 2:
                break
        except Exception:
            clean_turns = []

    used_fallback = False
    if len(clean_turns) < 2:
        used_fallback = True
        short = text.strip().split(". ")[0][:180]
        clean_turns = [
            {"name": "Aarya", "text": f"Wait Shubh, in {title}, what is the real takeaway from {section}?"},
            {"name": "Shubh", "text": f"Simple hai Aarya. {short}."},
            {"name": "Aarya", "text": "Oh nice! So we do not need to memorize the scary math first, just this core idea?"},
            {"name": "Shubh", "text": "Exactly! Once this picture clicks in your head, the rest of the paper feels way easier."},
        ]

    from app.pipeline.speak import is_expressive_model, speak_one
    expressive = is_expressive_model(model)

    def _speak_turn(idx_turn):
        idx, turn = idx_turn
        speaker = "aparna_en_companion" if turn["name"] == "Aarya" else "shubh_enhi_companion"
        mood_id = "curious" if turn["name"] == "Aarya" else "chill"
        wav_bytes, _ = speak_one(
            f"pod_{idx}", turn["text"], mood_id, model, speaker, lang_code,
            expressive=expressive, calm=False, dry_run=False,
        )
        return wav_bytes

    with ThreadPoolExecutor(max_workers=4) as pool:
        wav_blobs = list(pool.map(_speak_turn, enumerate(clean_turns)))

    combined = _stitch_wavs(wav_blobs, pause_ms=220)
    result = {
        "lang": lang_code,
        "turns": clean_turns,
        "audio": "data:audio/wav;base64," + base64.b64encode(combined).decode("ascii"),
    }
    if not used_fallback:
        try:
            cache_path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
        except OSError:
            pass
    return result


# Ephemeral in-memory geo cache (never persisted to disk; no raw IPs stored).
_geo_cache: dict[str, tuple[float, dict]] = {}
_geo_lock = threading.Lock()


def _detect_region_lang(headers, client_ip: str) -> dict:
    """Detect suggested reading language from proxy geo headers, ephemeral IP geo, or Accept-Language."""
    region_code = (
        headers.get("X-Vercel-IP-Country-Region")
        or headers.get("CF-Region-Code")
        or headers.get("X-Region-Code")
        or ""
    ).strip()
    region_name = (headers.get("CF-Region") or "").strip()
    accept_lang = (headers.get("Accept-Language") or "").strip()

    if region_code or region_name:
        lang_code, src = detect_lang_from_region(region_code, region_name, accept_lang)
        prof = get_lang_profile(lang_code)
        return {
            "lang": lang_code,
            "name": prof["name"],
            "native_label": prof["native_label"],
            "region": region_name or region_code,
            "source": src,
        }

    # Ephemeral in-memory lookup (keyed by salted hash, never saved to disk).
    ip_key = hashlib.sha256((client_ip or "local").encode()).hexdigest()[:16]
    now = time.time()
    with _geo_lock:
        cached = _geo_cache.get(ip_key)
        if cached and now - cached[0] < 600:
            return cached[1]

    geo_region_code, geo_region_name = "", ""
    try:
        is_private = (
            not client_ip
            or client_ip in ("127.0.0.1", "::1", "localhost")
            or client_ip.startswith(("10.", "192.168.", "172."))
        )
        url = (
            "http://ip-api.com/json/?fields=status,countryCode,region,regionName"
            if is_private
            else f"http://ip-api.com/json/{client_ip}?fields=status,countryCode,region,regionName"
        )
        req = urllib.request.Request(url, headers={"User-Agent": "PaperPadhYaar/1.0"})
        with urllib.request.urlopen(req, timeout=2.5) as resp:
            g = json.loads(resp.read().decode("utf-8"))
        if g.get("status") == "success" and g.get("countryCode") == "IN":
            geo_region_code = str(g.get("region") or "")
            geo_region_name = str(g.get("regionName") or "")
    except Exception:
        pass

    lang_code, src = detect_lang_from_region(geo_region_code, geo_region_name, accept_lang)
    prof = get_lang_profile(lang_code)
    out = {
        "lang": lang_code,
        "name": prof["name"],
        "native_label": prof["native_label"],
        "region": geo_region_name or geo_region_code or "India",
        "source": src,
    }
    with _geo_lock:
        if len(_geo_cache) > 512:
            _geo_cache.clear()
        _geo_cache[ip_key] = (now, out)
    return out


def _wav_peaks_and_duration(wav_bytes: bytes, bins: int = 200) -> tuple[list[float], float]:
    """Compute 200-bin normalized amplitude peaks and duration directly from PCM WAV bytes."""
    import array as _array
    with wave.open(io.BytesIO(wav_bytes), "rb") as w:
        n_frames = w.getnframes()
        rate = w.getframerate() or 22050
        sampwidth = w.getsampwidth()
        nch = w.getnchannels() or 1
        raw = w.readframes(n_frames)
    dur = round(n_frames / float(rate), 2)
    if sampwidth != 2 or not raw:
        return [0.25] * bins, max(dur, 1.0)
    samples = _array.array("h")
    samples.frombytes(raw)
    if nch > 1:
        samples = samples[::nch]
    total = len(samples)
    if total == 0:
        return [0.25] * bins, max(dur, 1.0)
    step = max(1, total // bins)
    raw_peaks = []
    for i in range(bins):
        start = min(total - 1, i * step)
        end = min(total, start + step)
        chunk = samples[start:end]
        mx = max((abs(s) for s in chunk), default=0)
        raw_peaks.append(mx)
    top = max(raw_peaks) or 1
    norm = [round(max(0.05, min(1.0, p / top)), 2) for p in raw_peaks]
    return norm, max(dur, 0.5)


def _generate_read_lang(
    title: str,
    section: str,
    text: str,
    lang: str,
    certainty_level: str | None = None,
    calm: bool = False,
    vibe: str = "classic",
    piece_index: int = 0,
    total_pieces: int = 6,
) -> dict:
    """Adapt one paper chapter into natural speech with tuned prosody, narrative episode arc,
    optional Simran 3-beat hooked vibe, Prism self-healing QA, and acoustic artifact auto-recovery."""
    if lang not in SUPPORTED_READ_LANGS:
        raise ValueError("Unsupported language")
    vibe_mode = "chill" if vibe == "chill" else "classic"
    prof = get_lang_profile(lang)
    pros = prosody_for(lang, certainty_level=certainty_level, calm=calm)
    model = env("SARVAM_TTS_MODEL", "bulbul:v4-flash")

    # Simran (simran_hi_conversation) is the winning nonchalant Hinglish voice for Hooked/Chill vibe.
    target_speaker = "simran_hi_conversation" if (vibe_mode == "chill" and lang == "en-IN") else prof["speaker"]
    tts_lang = "hi-IN" if (vibe_mode == "chill" and lang == "en-IN") else lang
    host_name = "Simran" if target_speaker == "simran_hi_conversation" else ("Aarya" if target_speaker == "aparna_en_companion" else prof["name"])

    cache_key = hashlib.sha256(
        json.dumps(
            {
                "v": 6,
                "title": title,
                "section": section,
                "text": text,
                "lang": lang,
                "vibe": vibe_mode,
                "piece_index": piece_index,
                "total_pieces": total_pieces,
                "certainty": certainty_level or "",
                "calm": calm,
                "model": model,
                "speaker": target_speaker,
            },
            sort_keys=True,
        ).encode()
    ).hexdigest()[:20]
    cache_path = DATA / "_cache" / "read_lang" / f"{cache_key}.json"
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    if cache_path.is_file():
        try:
            return json.loads(cache_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass

    # Episode narrative arc (inspired by Two Minute Papers, NotebookLM, KukuFM):
    # Each chapter plays a distinct story role so it NEVER sounds like the same template repeated 6 times.
    if piece_index == 0:
        arc_role = (
            f"CHAPTER 1 OF {total_pieces} (THE COLD OPEN): Introduce yourself casually ('Hey, {host_name} here...') "
            f"and hook the listener into what '{title}' is really about in 1 punchy breath, then deliver the first big discovery."
        )
    elif piece_index >= max(1, total_pieces - 1):
        arc_role = (
            f"FINAL CHAPTER ({piece_index + 1} OF {total_pieces} — THE MIC-DROP FINALE): "
            "Deliver this final insight and wrap up the whole paper with a memorable, satisfying takeaway like a great YouTube/podcast finale. "
            "Do NOT re-introduce yourself or repeat the paper title."
        )
    else:
        bridges = [
            "Open with a natural curiosity bridge ('Okay, so why was everyone stuck before this?' or 'Now here is where it gets interesting...')",
            "Open with a sharp twist ('Wait... here is the clever trick they pulled...')",
            "Open with a conversational check-in ('Alright, let us peek under the hood for a second...')",
            "Open with a skeptical friend's question ('Sounds cool, right? But does it actually hold up?')",
        ]
        bridge_hint = bridges[(piece_index - 1) % len(bridges)]
        arc_role = (
            f"CHAPTER {piece_index + 1} OF {total_pieces} (STORY CONTINUATION): {bridge_hint}. "
            "Do NOT re-introduce yourself, do NOT repeat the paper title, do NOT start with robotic 'In Section X', "
            "and do NOT force 'Here is my example' if the idea already paints a vivid picture."
        )

    certainty_guidance = {
        "pakka": "Weave in naturally (NOT robotically at word 1 every time!) that the authors actually measured/proved this (e.g. 'ये पक्का है, they measured this' or 'the numbers back this up').",
        "lagta_hai": "Weave in naturally that the authors are hedging or suspecting this — NOT claiming hard proof (e.g. 'उन्हें लगता है, it is still their hunch' or 'they only suspect this').",
        "proof_kahan": "Pause and point out warmly that the paper states this without showing proof here (e.g. 'रुको, proof कहाँ है? They do not actually test this part here').",
    }.get(certainty_level or "", "")

    chill_extra = (
        "\nHIGH-RETENTION STORYTELLING STYLE (Two Minute Papers / NotebookLM / Kuku FM):\n"
        "- Sound like a brilliant, enthusiastic friend telling a story — NEVER like someone reading bullet points or an abstract.\n"
        "- Win the first 3 seconds with a vivid pattern interrupt or relatable thought.\n"
        "- Structure into 3 crisp conversational beats: (1) fresh hook/bridge, (2) clear core insight, (3) memorable punchline.\n"
        "- Use short rhythmic spoken sentences, '...' right before a reveal, and zero stiff words ('Furthermore', 'In this section', 'Additionally').\n"
        if vibe_mode == "chill"
        else ""
    )
    sys_prompt = (
        f"You are {host_name}, a sharp, warm Indian audio-show host narrating an episode in {prof['name']} ({prof['native_label']}).\n"
        f"STORY ROLE: {arc_role}\n"
        f"{prof['style_rules']}{chill_extra}\n"
        "STRICT RULES:\n"
        f"{('- ' + certainty_guidance + chr(10)) if certainty_guidance else ''}"
        "- Keep it crisp, magnetic, and strictly under 410 characters total.\n"
        "- Preserve ALL facts and numbers from the source; never invent any new number or fact.\n"
        "- NO symbols (= + * / % [ ] < > # _ ^), NO citations, NO markdown, NO URLs.\n"
        "- Use commas for natural breath pauses and '...' before an important twist so syllable stress lands clearly.\n"
        "Reply with ONLY the spoken script text, nothing else."
    )
    user_prompt = f"Paper: {title}\nSection: {section}\nIdea to weave into the story:\n{text[:900]}"

    script = ""
    qa_meta = {"choice": "natural_spoken", "natural_prob": 1.0, "lint_issues": [], "audio_retried": False}
    messages = [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_prompt}]
    for attempt in range(3):
        try:
            raw = sarvam.chat(messages, max_tokens=8000, temperature=0.45, cache_tag=f"readlang-v6-{lang}-{vibe_mode}-{piece_index}-{attempt}")
        except Exception:
            continue
        candidate = re.sub(r"[*_`#\[\]<>]", "", raw).strip()
        candidate = " ".join(candidate.split())
        if len(candidate) > 435:
            cut = candidate[:435]
            end = max(cut.rfind(c) for c in ".?!।")
            candidate = cut[: end + 1] if end > 120 else cut.rsplit(" ", 1)[0] + "."
        issues = speakable_problems(candidate, lang=lang) + lint_naturalness(candidate, lang=lang)
        prism_res = prism_naturalness(candidate, lang=lang) if not issues else {"choice": "pending", "natural_prob": 0.0, "passed": False}
        qa_meta = {
            "choice": prism_res["choice"],
            "natural_prob": prism_res["natural_prob"],
            "lint_issues": issues,
            "audio_retried": False,
        }
        if not issues and prism_res["passed"]:
            script = candidate
            break
        script = candidate
        fix_hints = list(issues)
        if not prism_res["passed"] and prism_res["choice"] not in ("pending", "skipped"):
            fix_hints.append(
                f"Sarvam Prism rated this '{prism_res['choice']}' (natural={prism_res['natural_prob']}). "
                "Rewrite in warmer, more idiomatic spoken cadence with concrete nouns and natural breath pauses."
            )
        messages += [
            {"role": "assistant", "content": raw},
            {"role": "user", "content": "Fix these issues and reply with ONLY the clean spoken text: " + "; ".join(fix_hints)},
        ]

    if not script:
        raise ValueError("empty multilingual script")

    from app.pipeline.speak import EXPRESSIVE_LIMIT, FLASH_LIMIT, is_expressive_model, join_wavs, split_sentences
    expressive = is_expressive_model(model)
    limit = EXPRESSIVE_LIMIT if expressive else FLASH_LIMIT

    # Build beat list: in Chill mode, split into up to 3 micro-prosody beats (hook -> insight -> landing)
    # with safe pitch bounds (>= -0.04) so neural TTS never stretches sibilants ('ssssshhhhh').
    raw_sents = [s.strip() for s in re.split(r"(?<=[.!?।])\s+", script) if s.strip()]
    if vibe_mode == "chill" and len(raw_sents) >= 3:
        mid = max(1, len(raw_sents) // 2)
        beat_texts = [
            raw_sents[0],
            " ".join(raw_sents[1:mid + 1]),
            " ".join(raw_sents[mid + 1:]),
        ]
        beat_texts = [b for b in beat_texts if b.strip()]
    else:
        beat_texts = [script]

    # Psychoacoustic 3-beat arc (prevents neural habituation — inspired by Two Minute Papers & Pocket FM):
    # Beat 1: brisk curiosity hook (1.11x, +0.05 pitch) -> wins the first 3 seconds
    # Beat 2: cognitive speed bump (1.00x, -0.02 pitch) -> forces attention onto the core concept
    # Beat 3: energetic punchline (1.08x, +0.04 pitch, <happy>) -> memorable resolution
    base_pace = max(1.00, pros["pace"])
    chill_arcs = [
        {"pace": min(1.14, round(base_pace + 0.10, 2)), "pitch": 0.05, "loudness": 1.04, "tag": ""},
        {"pace": min(1.04, round(base_pace - 0.01, 2)), "pitch": -0.02, "loudness": 1.00, "tag": ""},
        {"pace": min(1.12, round(base_pace + 0.08, 2)), "pitch": 0.04, "loudness": 1.06, "tag": "<happy>" if not calm else ""},
    ]

    def _synth_beat(beat_text: str, speaker_id: str, m_id: str, arc: dict) -> bytes:
        m_expr = is_expressive_model(m_id)
        m_tag = arc["tag"] if m_expr and arc.get("tag") else ""
        m_limit = EXPRESSIVE_LIMIT if m_expr else FLASH_LIMIT
        parts = split_sentences(beat_text, m_limit - len(m_tag)) if len(beat_text) > (m_limit - len(m_tag)) else [beat_text]
        sub_clips = []
        for p in parts:
            body = {
                "text": (m_tag + p) if m_tag else p,
                "language_code": tts_lang,
                "model": m_id,
                "speaker": speaker_id,
                "pace": round(float(arc["pace"]), 2),
                "pitch": round(float(arc["pitch"]), 2),
                "loudness": round(float(arc["loudness"]), 2),
                "enable_preprocessing": True,
                "speech_sample_rate": 22050,
                "output_audio_codec": "wav",
            }
            wav, _ = sarvam.tts(body)
            # Acoustic QA: catch sustained sibilance hiss ('ssssshhhhh') or stretched duration and auto-heal!
            artifacts = detect_audio_artifacts(wav, p)
            if artifacts:
                qa_meta["audio_retried"] = True
                clean_body = dict(body)
                clean_body["text"] = p  # drop emotion/sound tag
                clean_body["pitch"] = 0.0
                clean_body["pace"] = max(0.95, min(1.02, clean_body["pace"]))
                try:
                    wav2, _ = sarvam.tts(clean_body)
                    if len(detect_audio_artifacts(wav2, p)) < len(artifacts):
                        wav = wav2
                except Exception:
                    pass
            sub_clips.append(wav)
        return sub_clips[0] if len(sub_clips) == 1 else join_wavs(sub_clips, gap_ms=140)

    def _synth_with_speaker(speaker_id: str, use_model: str | None = None) -> bytes:
        m_id = use_model or model
        clips = []
        for i, bt in enumerate(beat_texts):
            arc = chill_arcs[min(i, len(chill_arcs) - 1)] if vibe_mode == "chill" else pros
            clips.append(_synth_beat(bt, speaker_id, m_id, arc))
        gap = 115 if vibe_mode == "chill" else 200
        return clips[0] if len(clips) == 1 else join_wavs(clips, gap_ms=gap)

    used_speaker = target_speaker
    wav_bytes = None
    for cand_speaker, cand_model in (
        (target_speaker, model),
        (prof["fallback_speaker"], model),
        ("aparna_en_companion", "bulbul:v4-flash"),
    ):
        try:
            wav_bytes = _synth_with_speaker(cand_speaker, cand_model)
            used_speaker = cand_speaker
            break
        except Exception:
            continue
    if wav_bytes is None:
        raise RuntimeError("tts_failed")

    peaks, duration = _wav_peaks_and_duration(wav_bytes, bins=200)
    result = {
        "lang": lang,
        "vibe": vibe_mode,
        "name": prof["name"],
        "native_label": prof["native_label"],
        "voice": used_speaker,
        "text": script,
        "audio": "data:audio/wav;base64," + base64.b64encode(wav_bytes).decode("ascii"),
        "peaks": peaks,
        "duration": duration,
        "prosody": {
            "pace": pros["pace"],
            "pitch": pros["pitch"],
            "emotion": "chill-3beat" if vibe_mode == "chill" else (pros["tag"] or "neutral"),
        },
        "qa": qa_meta,
    }
    try:
        cache_path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    except OSError:
        pass
    return result


def _generate_guide_voice(text: str, lang: str = "en-IN") -> dict:
    """Short Sarvam TTS clip for the blind-first Stereo Voice Guide, cached permanently by hash."""
    clean = re.sub(r"[*_`#\[\]<>]", "", text).strip()[:140]
    if not clean:
        raise ValueError("empty guide text")
    lang_code = lang if lang in SUPPORTED_READ_LANGS else "en-IN"
    model = env("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    speaker = get_lang_profile(lang_code)["speaker"]
    cache_key = hashlib.sha256(
        json.dumps({"v": 1, "text": clean, "lang": lang_code, "model": model, "speaker": speaker}, sort_keys=True).encode()
    ).hexdigest()[:20]
    cache_dir = DATA / "_cache" / "guide"
    cache_dir.mkdir(parents=True, exist_ok=True)
    wav_path = cache_dir / f"{cache_key}.wav"
    if wav_path.is_file():
        return {
            "audio": "data:audio/wav;base64," + base64.b64encode(wav_path.read_bytes()).decode("ascii"),
            "voice": speaker,
            "cached": True,
        }

    body = {
        "text": clean,
        "language_code": lang_code,
        "model": model,
        "speaker": speaker,
        "pace": 1.08,
        "pitch": 0.0,
        "loudness": 0.95,
        "enable_preprocessing": True,
        "speech_sample_rate": 22050,
        "output_audio_codec": "wav",
    }
    try:
        wav_bytes, _ = sarvam.tts(body)
    except Exception:
        body["speaker"] = "aparna_en_companion"
        body["language_code"] = "en-IN"
        wav_bytes, _ = sarvam.tts(body)
        speaker = "aparna_en_companion"

    try:
        wav_path.write_bytes(wav_bytes)
    except OSError:
        pass
    return {
        "audio": "data:audio/wav;base64," + base64.b64encode(wav_bytes).decode("ascii"),
        "voice": speaker,
        "cached": False,
    }


def _set_job(job_id: str, **updates):
    with jobs_lock:
        job = JOBS.get(job_id)
        if job is not None:
            job.update(updates)


def _download_arxiv_pdf(arxiv_id: str) -> bytes:
    url = f"https://arxiv.org/pdf/{arxiv_id}.pdf"
    req = urllib.request.Request(url, headers={"User-Agent": "PaperPadhYaar/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        chunks = []
        total = 0
        while True:
            buf = resp.read(65536)
            if not buf:
                break
            total += len(buf)
            if total > MAX_DOWNLOAD_BYTES:
                raise ValueError("PDF exceeds size limit")
            chunks.append(buf)
    data = b"".join(chunks)
    if not data.startswith(b"%PDF-"):
        raise ValueError("Downloaded file is not a PDF")
    return data


def _trim_pdf_bytes(pdf_bytes: bytes) -> tuple[bytes, int, bool]:
    """Trim PDF to first MAX_INGEST_PAGES pages so Document AI finishes in 1 fast job."""
    import pypdf

    reader = pypdf.PdfReader(io.BytesIO(pdf_bytes))
    total_pages = len(reader.pages)
    if total_pages <= MAX_INGEST_PAGES:
        return pdf_bytes, total_pages, False
    writer = pypdf.PdfWriter()
    for page in reader.pages[:MAX_INGEST_PAGES]:
        writer.add_page(page)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue(), total_pages, True


def _run_ingest_job(job_id: str, paper_id: str, arxiv_id: str | None, pdf_bytes: bytes | None):
    stage = "downloading"
    try:
        _set_job(job_id, status="running", stage="downloading",
                 detail="Downloading PDF from arXiv..." if arxiv_id else "Preparing uploaded PDF...")
        pdir = paper_dir(paper_id)
        pdf_path = pdir / "source.pdf"

        raw_bytes = _download_arxiv_pdf(arxiv_id) if arxiv_id else pdf_bytes
        trimmed_bytes, total_pages, was_trimmed = _trim_pdf_bytes(raw_bytes)
        pdf_path.write_bytes(trimmed_bytes)
        if was_trimmed:
            _set_job(job_id, detail=f"Trimmed {total_pages}-page PDF to first {MAX_INGEST_PAGES} pages.")

        stage = "parsing"
        _set_job(job_id, stage="parsing", detail="Reading layout, equations, and figures...")
        if not (pdir / "parsed.json").is_file():
            from app.pipeline import parse as parse_mod
            parse_mod.parse(pdf_path, paper_id)

        stage = "chunking"
        _set_job(job_id, stage="chunking", detail="Breaking paper into one idea per chunk...")
        if not (pdir / "chunks.json").is_file():
            from app.pipeline import chunk as chunk_mod
            chunk_mod.chunk(paper_id)

        stage = "rating_claims"
        _set_job(job_id, stage="rating_claims", detail="Rating main claims and evidence strength...")
        if not (pdir / "claims.json").is_file():
            from app.pipeline import claims as claims_mod
            claims_mod.run(paper_id)

        stage = "recording_audio"
        _set_job(job_id, stage="recording_audio", detail="Writing script and recording audio...")
        export_dir = DATA / paper_id / "export"
        from app.pipeline import build_paper
        build_paper.build_playable_paper(paper_id, export_dir)

        paper_json = export_dir / "paper.json"
        title = paper_id
        if paper_json.is_file():
            try:
                doc = json.loads(paper_json.read_text(encoding="utf-8"))
                if isinstance(doc.get("title"), str) and doc["title"].strip():
                    title = doc["title"].strip()
            except (OSError, ValueError):
                pass

        base = f"/live/{paper_id}/"
        _set_job(
            job_id,
            status="ready",
            stage="ready",
            detail="Paper is ready to play.",
            base=base,
            title=title,
            result={"paper_id": paper_id, "base": base, "title": title},
            error=None,
        )
    except (Exception, SystemExit) as e:
        err_type = type(e).__name__
        print(f"ingest {job_id} ({paper_id}) failed at {stage}: {err_type}", flush=True)
        friendly_err = {
            "downloading": "Could not download that PDF. Check the arXiv link or try another paper.",
            "parsing": "Could not read this PDF cleanly. Try again or pick another paper.",
            "chunking": "Could not split this paper into ideas. Try another paper.",
            "rating_claims": "Could not finish analyzing this paper's claims. Try again or pick another paper.",
            "recording_audio": "Voice recording timed out. Try again in a moment.",
        }.get(stage, "Something interrupted processing. Try again or pick another paper.")
        _set_job(
            job_id,
            status="error",
            stage=stage,
            detail=friendly_err,
            error=friendly_err,
        )
    finally:
        with jobs_lock:
            if ACTIVE_PAPER_JOBS.get(paper_id) == job_id:
                ACTIVE_PAPER_JOBS.pop(paper_id, None)


def _job_public_view(job: dict) -> dict:
    return {
        "job_id": job["job_id"],
        "paper_id": job["paper_id"],
        "status": job["status"],
        "stage": job["stage"],
        "detail": job["detail"],
        "base": job.get("base"),
        "error": job.get("error"),
    }


def _record_guess(paper_id: str, claim_id: str, intended: str, guessed: str):
    DATA.mkdir(parents=True, exist_ok=True)
    record = {
        "ts": int(time.time()),
        "paper_id": paper_id,
        "claim_id": claim_id,
        "intended": intended,
        "guessed": guessed,
    }
    line = json.dumps(record, ensure_ascii=False) + "\n"
    with guess_file_lock:
        with open(DATA / "guesses.jsonl", "a", encoding="utf-8") as f:
            f.write(line)


def _guesses_summary() -> dict:
    matrix = {i: {g: 0 for g in GUESS_LEVELS} for i in GUESS_LEVELS}
    total = 0
    correct = 0
    path = DATA / "guesses.jsonl"
    if path.is_file():
        with guess_file_lock:
            lines = path.read_text(encoding="utf-8").splitlines()
        for line in lines:
            if not line.strip():
                continue
            try:
                rec = json.loads(line)
            except ValueError:
                continue
            intended = rec.get("intended")
            guessed = rec.get("guessed")
            if intended in matrix and guessed in matrix[intended]:
                matrix[intended][guessed] += 1
                total += 1
                if intended == guessed:
                    correct += 1
    return {
        "total": total,
        "too_early": total < 30,
        "correct": correct,
        "accuracy": round(correct / total, 4) if total else 0.0,
        "matrix": matrix,
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kw):
        super().__init__(*args, directory=static_root(), **kw)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def reply(self, code, data):
        out = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(out)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(out)

    def list_directory(self, path):
        self.send_error(404)

    def _client_id(self) -> str:
        return self.headers.get("X-Forwarded-For", self.client_address[0]).split(",")[0].strip()

    def _serve_file(self, file_path: str):
        size = os.path.getsize(file_path)
        ctype = self.guess_type(file_path)
        part = RANGE_RE.fullmatch(self.headers.get("Range", ""))
        if part:
            start = int(part.group(1))
            end = min(int(part.group(2) or size - 1), size - 1)
            if start > end or start >= size:
                return self.send_error(416)
            self.send_response(206)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.send_header("Content-Length", str(end - start + 1))
            self.send_header("Accept-Ranges", "bytes")
            self.end_headers()
            with open(file_path, "rb") as f:
                f.seek(start)
                self.wfile.write(f.read(end - start + 1))
            return

        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()
        with open(file_path, "rb") as f:
            while True:
                buf = f.read(65536)
                if not buf:
                    break
                self.wfile.write(buf)

    def _handle_live_get(self, route: str):
        # /live/<paper_id>/<rest>
        rel = route[len("/live/"):]
        if "/" not in rel:
            return self.send_error(404)
        paper_id, rest = rel.split("/", 1)
        if not PAPER_ID_RE.fullmatch(paper_id) or not rest:
            return self.send_error(404)
        export_root = (DATA / paper_id / "export").resolve()
        if not export_root.is_dir():
            return self.send_error(404)
        target = (export_root / unquote(rest)).resolve()
        if not target.is_relative_to(export_root) or not target.is_file():
            return self.send_error(404)
        return self._serve_file(str(target))

    def _read_json_body(self, max_bytes: int):
        if not self.headers.get("Content-Type", "").lower().startswith("application/json"):
            self.reply(415, {"error": "Send JSON."})
            return None
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.reply(400, {"error": "I could not read that request."})
            return None
        if not 0 < length <= max_bytes:
            self.reply(413, {"error": "That is too long."})
            return None
        try:
            body = json.loads(self.rfile.read(length))
        except ValueError:
            self.reply(400, {"error": "I could not read that request."})
            return None
        if not isinstance(body, dict):
            self.reply(400, {"error": "I could not read that request."})
            return None
        return body

    def _handle_ingest(self):
        body = self._read_json_body(MAX_INGEST_BODY)
        if body is None:
            return
        arxiv_id = None
        pdf_bytes = None
        try:
            if "arxiv" in body and body.get("arxiv"):
                arxiv_id = parse_arxiv_id(body["arxiv"])
                paper_id = f"arxiv_{arxiv_id.replace('.', '_')}"
            elif "pdf_base64" in body and body.get("pdf_base64"):
                filename = field(body, "filename", 200)
                raw_b64 = body.get("pdf_base64")
                if not isinstance(raw_b64, str) or not raw_b64.strip():
                    raise ValueError("pdf_base64")
                raw_b64 = raw_b64.strip()
                if "," in raw_b64 and raw_b64.lower().startswith("data:"):
                    raw_b64 = raw_b64.split(",", 1)[1]
                pdf_bytes = base64.b64decode(raw_b64, validate=True)
                if not pdf_bytes.startswith(b"%PDF-"):
                    raise ValueError("pdf_magic")
                paper_id = slugify_filename(filename, pdf_bytes)
            else:
                raise ValueError("missing_source")
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "Provide a valid arXiv ID/URL or a PDF file."})

        # Reuse finished export immediately without spending credits.
        export_json = DATA / paper_id / "export" / "paper.json"
        if export_json.is_file():
            title = paper_id
            try:
                doc = json.loads(export_json.read_text(encoding="utf-8"))
                if isinstance(doc.get("title"), str) and doc["title"].strip():
                    title = doc["title"].strip()
            except (OSError, ValueError):
                pass
            job_id = uuid.uuid4().hex[:12]
            base = f"/live/{paper_id}/"
            with jobs_lock:
                JOBS[job_id] = {
                    "job_id": job_id,
                    "paper_id": paper_id,
                    "status": "ready",
                    "stage": "ready",
                    "detail": "Paper is already ready to play.",
                    "base": base,
                    "title": title,
                    "result": {"paper_id": paper_id, "base": base, "title": title},
                    "error": None,
                }
            return self.reply(202, {"job_id": job_id, "paper_id": paper_id, "status": "ready"})

        # Reuse an in-flight job for the same paper_id.
        with jobs_lock:
            existing_id = ACTIVE_PAPER_JOBS.get(paper_id)
            if existing_id and existing_id in JOBS:
                existing = JOBS[existing_id]
                return self.reply(202, {
                    "job_id": existing_id,
                    "paper_id": paper_id,
                    "status": existing["status"],
                })

        if not ingest_allowed(self._client_id()):
            return self.reply(429, {"error": "The upload limit is reached for now. Try again later."})

        job_id = uuid.uuid4().hex[:12]
        with jobs_lock:
            JOBS[job_id] = {
                "job_id": job_id,
                "paper_id": paper_id,
                "status": "queued",
                "stage": "queued",
                "detail": "Queued for processing.",
                "base": None,
                "title": None,
                "result": None,
                "error": None,
            }
            ACTIVE_PAPER_JOBS[paper_id] = job_id

        t = threading.Thread(
            target=_run_ingest_job,
            args=(job_id, paper_id, arxiv_id, pdf_bytes),
            daemon=True,
        )
        t.start()
        return self.reply(202, {"job_id": job_id, "paper_id": paper_id, "status": "queued"})

    def _handle_guess(self):
        body = self._read_json_body(MAX_GUESS_BODY)
        if body is None:
            return
        try:
            paper_id = field(body, "paper_id" if "paper_id" in body else "paperId", 80)
            claim_key = "claim_id" if "claim_id" in body else ("piece_id" if "piece_id" in body else "claimId")
            intended_key = "intended" if "intended" in body else ("actual" if "actual" in body else "intended_level")
            guessed_key = "guessed" if "guessed" in body else ("guess" if "guess" in body else "guessed_level")
            claim_id = field(body, claim_key, 40)
            intended = field(body, intended_key, 20)
            guessed = field(body, guessed_key, 20)
            if (not PAPER_ID_RE.fullmatch(paper_id) or not CLAIM_ID_RE.fullmatch(claim_id)
                    or intended not in GUESS_LEVELS or guessed not in GUESS_LEVELS):
                raise ValueError("guess")
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "Invalid guess payload."})

        if not guess_allowed(self._client_id()):
            return self.reply(429, {"error": "Too many guesses for now. Try again later."})

        try:
            _record_guess(paper_id, claim_id, intended, guessed)
        except OSError as e:
            print(f"/api/guess failed: {type(e).__name__}", flush=True)
            return self.reply(500, {"error": "Could not save guess."})

        return self.reply(200, {"ok": True, "correct": intended == guessed})

    def do_GET(self):
        route = urlsplit(self.path).path
        if route == "/api/health":
            return self.reply(200, {"ask": bool(env("SARVAM_API_KEY")), "model_configured": bool(env("SARVAM_TTS_MODEL"))})
        if route == "/api/papers":
            return self.reply(200, {"papers": list_papers()})
        if route == "/api/trending":
            refresh = "refresh=1" in urlsplit(self.path).query
            return self.reply(200, _get_trending_papers(refresh=refresh))
        if route == "/api/region-lang":
            return self.reply(200, _detect_region_lang(self.headers, self._client_id()))
        if route == "/api/guesses/summary":
            return self.reply(200, _guesses_summary())
        if route.startswith("/api/jobs/"):
            job_id = route[len("/api/jobs/"):].strip("/")
            with jobs_lock:
                job = JOBS.get(job_id)
                view = _job_public_view(job) if job else None
            if view is None:
                return self.reply(404, {"error": "Job not found."})
            return self.reply(200, view)
        if route.startswith("/live/"):
            return self._handle_live_get(route)

        # Phones ask for audio in pieces (Range), which the standard server does not do.
        part = RANGE_RE.fullmatch(self.headers.get("Range", ""))
        path = self.translate_path(self.path)
        if not part or not os.path.isfile(path):
            return super().do_GET()
        return self._serve_file(path)

    def do_POST(self):
        route = urlsplit(self.path).path
        if route == "/api/ingest":
            return self._handle_ingest()
        if route == "/api/guess":
            return self._handle_guess()
        if route == "/api/podcast":
            body = self._read_json_body(MAX_BODY)
            if body is None:
                return
            try:
                title = field(body, "title", 180)
                section = field(body, "section", 120, False) or "Main idea"
                text = field(body, "text", 900)
                lang = field(body, "lang", 16, False) or "en-IN"
            except (ValueError, KeyError, TypeError):
                return self.reply(400, {"error": "Invalid podcast request."})
            if not allowed(self._client_id()):
                return self.reply(429, {"error": "Limit reached for now. The paper still plays."})
            try:
                return self.reply(200, _generate_podcast(title, section, text, lang))
            except (Exception, SystemExit) as e:
                print(f"/api/podcast failed: {type(e).__name__}", flush=True)
                return self.reply(502, {"error": "Could not generate 2-host podcast right now."})
        if route == "/api/read-lang":
            if not env("SARVAM_API_KEY"):
                return self.reply(503, {"error": "SARVAM_API_KEY is not configured on this server — using English/Hinglish."})
            body = self._read_json_body(MAX_BODY)
            if body is None:
                return
            try:
                title = field(body, "title", 180)
                section = field(body, "section", 120, False) or "Main idea"
                text = field(body, "text", 2500)
                lang = field(body, "lang", 16)
                certainty = field(body, "certainty_level", 24, False) or None
                calm = body.get("calm") is True
                vibe = field(body, "vibe", 16, False) or "classic"
                piece_index = int(body.get("piece_index", 0) or 0)
                total_pieces = max(1, int(body.get("total_pieces", 6) or 6))
                if lang not in SUPPORTED_READ_LANGS:
                    raise ValueError("lang")
            except (ValueError, KeyError, TypeError):
                return self.reply(400, {"error": "Invalid language reading request."})
            if not allowed(self._client_id()):
                return self.reply(429, {"error": "Limit reached for now. The paper still plays."})
            try:
                return self.reply(200, _generate_read_lang(title, section, text, lang, certainty, calm, vibe, piece_index, total_pieces))
            except (Exception, SystemExit) as e:
                print(f"/api/read-lang failed: {type(e).__name__}", flush=True)
                return self.reply(502, {"error": "Could not generate audio in that language right now."})
        if route == "/api/guide-voice":
            body = self._read_json_body(MAX_GUESS_BODY)
            if body is None:
                return
            try:
                text = field(body, "text", 140)
                lang = field(body, "lang", 16, False) or "en-IN"
            except (ValueError, KeyError, TypeError):
                return self.reply(400, {"error": "Invalid guide voice request."})
            if not guess_allowed(self._client_id()):
                return self.reply(429, {"error": "Guide voice limit reached."})
            try:
                return self.reply(200, _generate_guide_voice(text, lang))
            except (Exception, SystemExit) as e:
                print(f"/api/guide-voice failed: {type(e).__name__}", flush=True)
                return self.reply(502, {"error": "Guide voice unavailable."})
        if route not in ("/api/ask", "/api/grade", "/api/hear"):
            return self.reply(404, {"error": "Not found."})

        body = self._read_json_body(MAX_BODY)
        if body is None:
            return
        try:
            calm = body.get("calm") is True
            lang = field(body, "lang", 16, False) or "en-IN"
            if route == "/api/ask":
                args = (field(body, "question", 300), field(body, "current", 800, False), calm, lang)
                work = lambda: doubt.ask(*args)
            elif route == "/api/grade":
                args = (field(body, "check", 250), field(body, "reply", 300), calm, lang)
                work = lambda: doubt.grade(*args)
            else:
                mime = field(body, "mime", 60).split(";")[0]
                audio = base64.b64decode(field(body, "audio", MAX_BODY), validate=True)
                name = "doubt." + TYPES[mime]
                work = lambda: {"text": sarvam.transcribe(audio, name, mime)[:300]}
        except (ValueError, KeyError, AttributeError, TypeError):
            return self.reply(400, {"error": "I could not read that request."})

        if not allowed(self._client_id()):
            return self.reply(429, {"error": "The question limit is reached for now. The paper still plays."})
        try:
            self.reply(200, work())
        except (Exception, SystemExit) as e:  # SystemExit: no key or no credits
            print(f"{route} failed: {type(e).__name__}", flush=True)  # never the message
            self.reply(502, {"error": "I could not get an answer just now. Try again later."})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    host = "0.0.0.0" if "PORT" in os.environ else "127.0.0.1"
    print(f"Paper Padh, Yaar on http://localhost:{port}")
    ThreadingHTTPServer((host, port), Handler).serve_forever()
