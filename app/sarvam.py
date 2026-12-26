"""Sarvam API calls. Every paid call is cached on disk by a hash of its exact input,
so the same input is never paid for twice."""

import hashlib
import io
import json
import time
import zipfile

import requests

from app.config import CACHE, env, sarvam_key

BASE = "https://api.sarvam.ai"
RETRY = {429, 500, 502, 503, 504}


def _hash(*parts):
    h = hashlib.sha256()
    for p in parts:
        h.update(p if isinstance(p, bytes) else json.dumps(p, sort_keys=True, ensure_ascii=False).encode("utf-8"))
    return h.hexdigest()


def _request(method, path, **kw):
    headers = {"api-subscription-key": sarvam_key(), **kw.pop("headers", {})}
    timeout = kw.pop("timeout", 120)
    for attempt in range(4):
        r = requests.request(method, BASE + path, headers=headers, timeout=timeout, **kw)
        if r.status_code in RETRY and attempt < 3:
            wait = int(r.headers.get("Retry-After") or 2 ** (attempt + 1))
            print(f"  Sarvam busy ({r.status_code}), retrying in {wait}s")
            time.sleep(wait)
            continue
        if r.status_code == 402:
            raise SystemExit("Sarvam credits are used up (402).")
        if not r.ok:
            raise RuntimeError(f"Sarvam {method} {path} failed with {r.status_code}: {r.text[:800]}")
        return r


# ---------- Document AI ----------

def digitise(pdf_bytes, language="en-IN", output_format="md"):
    """Run a Document AI digitise job on a PDF of at most 10 pages.
    Returns {filename: bytes} from the result zip. Cached by PDF hash and settings."""
    folder = CACHE / "docai"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{_hash(pdf_bytes, {'language': language, 'format': output_format})}.zip"
    if not path.exists():
        job = _request("POST", "/doc-ai/v1/job/digitise",
                       files={"file": ("part.pdf", pdf_bytes, "application/pdf")},
                       data={"language": language, "output_format": output_format}).json()
        job_id = job["job_id"]
        print(f"  Document AI job {job_id} started")
        while True:
            st = _request("GET", f"/doc-ai/v1/job/{job_id}/status").json()
            status = st["status"].lower()
            if status in {"completed", "partially_completed", "failed", "rejected"}:
                break
            time.sleep(5)
        if status in {"failed", "rejected"}:
            raise RuntimeError(f"Document AI job {job_id} {status}: {json.dumps(st)[:800]}")
        if status == "partially_completed":
            print(f"  warning: job {job_id} only partly completed: {json.dumps(st.get('usage'))}")
        dl = _request("GET", f"/doc-ai/v1/job/{job_id}/download-url").json()
        path.write_bytes(requests.request(dl.get("method", "GET"), dl["url"], timeout=120).content)
    with zipfile.ZipFile(io.BytesIO(path.read_bytes())) as z:
        return {name: z.read(name) for name in z.namelist() if not name.endswith("/")}


# ---------- Chat ----------

def chat(messages, model=None, temperature=0.4, max_tokens=8000, reasoning_effort="medium", cache_tag=None):
    """One chat completion. Returns the reply text. Cached by the full request plus cache_tag,
    which is never sent: bump it to get a fresh answer for the same request."""
    body = {"model": model or env("LLM_MODEL", "sarvam-105b"), "messages": messages,
            "temperature": temperature, "max_tokens": max_tokens, "reasoning_effort": reasoning_effort}
    folder = CACHE / "chat"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{_hash(body, cache_tag or '')}.json"
    if path.exists():
        resp = json.loads(path.read_text(encoding="utf-8"))
    else:
        resp = _request("POST", "/v2/chat/completions", json=body, timeout=300).json()
        choice = resp["choices"][0]
        if choice.get("finish_reason") == "length" or not (choice["message"].get("content") or "").strip():
            raise RuntimeError(f"Chat reply was cut off or empty (finish_reason={choice.get('finish_reason')})")
        path.write_text(json.dumps(resp, ensure_ascii=False), encoding="utf-8")
    return resp["choices"][0]["message"]["content"]


# ---------- Text to speech ----------

def tts(body):
    """One TTS request. Returns (wav_bytes, info). info has request_id, warnings and whether it
    came from the cache. Cached by the exact request body."""
    import base64
    folder = CACHE / "tts"
    folder.mkdir(parents=True, exist_ok=True)
    key = _hash(body)
    path, meta = folder / f"{key}.wav", folder / f"{key}.json"
    if path.exists():
        info = json.loads(meta.read_text(encoding="utf-8")) if meta.exists() else {}
        return path.read_bytes(), {**info, "cached": True}
    resp = _request("POST", "/text-to-speech", json=body, timeout=120).json()
    audio = base64.b64decode("".join(resp["audios"]))
    path.write_bytes(audio)
    info = {k: v for k, v in resp.items() if k != "audios"}
    meta.write_text(json.dumps(info, ensure_ascii=False), encoding="utf-8")
    return audio, {**info, "cached": False}


# ---------- Speech to text ----------

def transcribe(audio, filename, mime):
    """Words from a short recording (under 30 seconds). Cached by the audio bytes."""
    folder = CACHE / "stt"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{_hash(audio)}.json"
    if path.exists():
        resp = json.loads(path.read_text(encoding="utf-8"))
    else:
        resp = _request("POST", "/speech-to-text", files={"file": (filename, audio, mime)},
                        data={"model": "saaras:v3", "mode": "codemix", "language_code": "unknown"}).json()
        path.write_text(json.dumps(resp, ensure_ascii=False), encoding="utf-8")
    return resp.get("transcript") or ""


# ---------- Decisions (Sarvam Prism) ----------

def prism(state, questions, model="sarvam-prism", cache_tag=None):
    """One Sarvam Prism decision call (POST /v2/systemone). Cached by full request plus cache_tag."""
    body = {"model": model, "state": state, "questions": questions}
    folder = CACHE / "prism"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{_hash(body, cache_tag or '')}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    resp = _request("POST", "/v2/systemone", json=body, timeout=60).json()
    path.write_text(json.dumps(resp, ensure_ascii=False), encoding="utf-8")
    return resp
