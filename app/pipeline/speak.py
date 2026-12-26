"""Stage 5, speak: synthesise cached TTS audio for every spoken chunk and the pain meter.

    python -m app.pipeline.speak attention
    python -m app.pipeline.speak attention --only c001 c022
    python -m app.pipeline.speak attention --calm
    python -m app.pipeline.speak attention --dry-run

Reads script.json and mood.json, writes data/<paper_id>/audio/<id>.wav and manifest.json.
Every paid API call is cached in data/_cache/tts/ by exact request body hash.
"""

import argparse
import io
import json
import re
import sys
import wave
from concurrent.futures import ThreadPoolExecutor, as_completed

from app.config import ROOT, env, paper_dir
from app.sarvam import tts

MOODS = {m["id"]: m for m in json.loads((ROOT / "moods.json").read_text(encoding="utf-8"))}

LOUDNESS_CAP = 1.5  # hard cap for listener safety (below API max 2.5)
EXPRESSIVE_LIMIT = 500  # characters per request on Sarvam's latest expressive TTS model, tags included
FLASH_LIMIT = 2500      # characters per REST request on Flash

RANGES = {
    "pace": (0.5, 2.0),
    "pitch": (-0.5, 0.5),
    "loudness": (0.1, LOUDNESS_CAP),
    "temperature": (0.01, 1.0),
}


def clamp(name, value):
    lo, hi = RANGES[name]
    return max(lo, min(hi, value))


def is_expressive_model(model):
    return "flash" not in (model or "").lower()


def split_sentences(text, limit):
    """Split text into pieces <= limit chars on sentence boundaries, with clause/word fallback."""
    parts, cur = [], ""
    sentences = re.split(r"(?<=[.!?।])\s+", text.strip())
    for s in sentences:
        if len(s) > limit:
            if cur:
                parts.append(cur)
                cur = ""
            # Fallback: split long sentence on clauses, then words.
            for piece in _split_long_sentence(s, limit):
                parts.append(piece)
            continue
        if cur and len(cur) + 1 + len(s) > limit:
            parts.append(cur)
            cur = s
        else:
            cur = f"{cur} {s}".strip()
    if cur:
        parts.append(cur)
    return parts


def _split_long_sentence(sentence, limit):
    parts, cur = [], ""
    for clause in re.split(r"(?<=[,;:])\s+", sentence.strip()):
        if len(clause) > limit:
            if cur:
                parts.append(cur)
                cur = ""
            words = clause.split()
            wcur = ""
            for w in words:
                if wcur and len(wcur) + 1 + len(w) > limit:
                    parts.append(wcur)
                    wcur = w
                else:
                    wcur = f"{wcur} {w}".strip()
            if wcur:
                parts.append(wcur)
            continue
        if cur and len(cur) + 1 + len(clause) > limit:
            parts.append(cur)
            cur = clause
        else:
            cur = f"{cur} {clause}".strip()
    if cur:
        parts.append(cur)
    return parts


def join_wavs(clips, gap_ms=250):
    out = io.BytesIO()
    with wave.open(io.BytesIO(clips[0])) as w0:
        params = w0.getparams()
    with wave.open(out, "wb") as w:
        w.setparams(params)
        silence = b"\x00" * int(params.framerate * gap_ms / 1000) * params.sampwidth * params.nchannels
        for i, c in enumerate(clips):
            with wave.open(io.BytesIO(c)) as r:
                assert r.getparams()[:3] == params[:3], "clips differ in audio format"
                if i:
                    w.writeframes(silence)
                w.writeframes(r.readframes(r.getnframes()))
    return out.getvalue()


def wav_seconds(wav_bytes):
    with wave.open(io.BytesIO(wav_bytes)) as w:
        frames = w.getnframes()
        rate = w.getframerate()
        assert frames > 0 and rate > 0, "empty wav audio"
        return frames / rate


def mood_tags(mood_id, calm=False):
    """Return (emotion_tag, lead_sound_tag) for the expressive model."""
    mood = MOODS[mood_id]
    tagged = mood.get("tagged", "")
    emotion = (re.match(r"<\w+>", tagged) or [""])[0]
    sound = (re.match(r"\[(LAUGH|CRY|SIGH|COUGH)\]", tagged) or [""])[0]

    # Commentary is used across multi-sentence results tables; <happy> + brisk pace
    # sounds energetic without shouting through dense numbers.
    if mood_id == "commentary" and emotion == "<shout>":
        emotion = "<happy>"

    if calm:
        if emotion == "<shout>":
            emotion = ""
        sound = ""
    return emotion, sound


def build_parts(text, mood_id, expressive, calm=False):
    """Prepare the list of request texts for one chunk."""
    if not expressive:
        return split_sentences(text, FLASH_LIMIT) if len(text) > FLASH_LIMIT else [text]

    emotion, sound = mood_tags(mood_id, calm=calm)
    lead_prefix = f"{sound} " if sound else ""
    max_part = EXPRESSIVE_LIMIT - len(emotion) - len(lead_prefix)
    raw_parts = split_sentences(text, max_part)
    out = []
    for i, p in enumerate(raw_parts):
        prefix = emotion + (lead_prefix if i == 0 else "")
        out.append(prefix + p)
    return out


def settings_for(mood_id, expressive, calm=False):
    mood = MOODS[mood_id]
    pace = clamp("pace", mood["pace"])
    pitch = clamp("pitch", mood["pitch"])
    loudness = clamp("loudness", mood["loudness"])
    if calm:
        pace = min(pace, 1.1)
        loudness = min(loudness, 1.0)
    s = {"pace": pace, "pitch": pitch, "loudness": loudness}
    if not expressive:
        s["temperature"] = clamp("temperature", mood["temperature"])
    return s


def speak_one(chunk_id, text, mood_id, model, speaker, language, expressive, calm=False, dry_run=False):
    parts = build_parts(text, mood_id, expressive=expressive, calm=calm)
    settings = settings_for(mood_id, expressive=expressive, calm=calm)
    bodies = []
    for t in parts:
        limit = EXPRESSIVE_LIMIT if expressive else FLASH_LIMIT
        if len(t) > limit:
            raise ValueError(f"{chunk_id}: part exceeds {limit} chars ({len(t)})")
        bodies.append({
            "text": t,
            "language_code": language,
            "model": model,
            "speaker": speaker,
            **settings,
            "enable_preprocessing": True,
            "speech_sample_rate": 22050,
            "output_audio_codec": "wav",
        })

    if dry_run:
        return None, {
            "id": chunk_id, "mood": mood_id, "requests": len(bodies),
            "chars": sum(len(b["text"]) for b in bodies),
            "cached_requests": 0, "new_requests": len(bodies),
            "seconds": 0.0, "warnings": [], "file": f"{chunk_id}.wav",
        }

    clips, infos = [], []
    for b in bodies:
        wav, info = tts(b)
        clips.append(wav)
        infos.append(info)

    wav_bytes = join_wavs(clips) if len(clips) > 1 else clips[0]
    secs = round(wav_seconds(wav_bytes), 2)
    cached_n = sum(1 for i in infos if i.get("cached"))
    warnings = [w for i in infos for w in (i.get("warnings") or [])]
    req_ids = [i.get("request_id") for i in infos if i.get("request_id")]
    return wav_bytes, {
        "id": chunk_id,
        "mood": mood_id,
        "requests": len(bodies),
        "chars": sum(len(b["text"]) for b in bodies),
        "cached_requests": cached_n,
        "new_requests": len(bodies) - cached_n,
        "new_chars": sum(len(b["text"]) for b, i in zip(bodies, infos) if not i.get("cached")),
        "seconds": secs,
        "warnings": warnings,
        "request_ids": req_ids,
        "file": f"{chunk_id}.wav",
    }


def speak(paper_id, only=None, calm=False, dry_run=False, speaker=None, language=None, model=None, workers=3):
    out = paper_dir(paper_id)
    audio_dir = out / ("audio_calm" if calm else "audio")
    audio_dir.mkdir(parents=True, exist_ok=True)

    model = model or env("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    speaker = speaker or env("SARVAM_TTS_SPEAKER", "aparna_en_companion")
    language = language or env("SARVAM_TTS_LANGUAGE", "en-IN")
    expressive = is_expressive_model(model)
    model_label = "expressive" if expressive else "flash"

    scripts = {s["id"]: s for s in json.loads((out / "script.json").read_text(encoding="utf-8"))["scripts"]}
    mood_data = json.loads((out / "mood.json").read_text(encoding="utf-8"))
    entries = mood_data["moods"]

    flagged = [e["id"] for e in entries if e.get("flagged") or scripts.get(e["id"], {}).get("problems")]
    if flagged:
        raise SystemExit(f"Refusing to speak flagged chunks: {', '.join(flagged)}")

    todo = [(e["id"], scripts[e["id"]]["script"], e["mood"]) for e in entries
            if not only or e["id"] in only]
    pm = mood_data.get("pain_meter")
    if pm and pm.get("script") and (not only or "pain_meter" in only):
        todo.append(("pain_meter", pm["script"], "recap"))

    print(f"Speak ({paper_id}): {len(todo)} items | voice={speaker} | model={model_label} | "
          f"calm={calm} | dry_run={dry_run} | workers={workers}", flush=True)

    manifest_path = audio_dir / "manifest.json"
    old_items = {}
    if manifest_path.exists() and not dry_run:
        prev = json.loads(manifest_path.read_text(encoding="utf-8"))
        old_items = {it["id"]: it for it in prev.get("items", [])}

    results, failed = [], []

    def _run_item(item):
        cid, text, mood_id = item
        return cid, mood_id, speak_one(
            cid, text, mood_id, model, speaker, language,
            expressive=expressive, calm=calm, dry_run=dry_run,
        )

    done_count = 0
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        futs = {pool.submit(_run_item, item): item for item in todo}
        for fut in as_completed(futs):
            done_count += 1
            cid, _, mood_id = futs[fut]
            try:
                _, _, (wav_bytes, info) = fut.result()
                if not dry_run:
                    (audio_dir / info["file"]).write_bytes(wav_bytes)
                    old_items[cid] = info
                results.append(info)
                status = "dry" if dry_run else ("cached" if info["new_requests"] == 0 else f"new:{info['new_requests']}")
                warn = f" WARN:{info['warnings']}" if info["warnings"] else ""
                print(f"  [{done_count:02d}/{len(todo):02d}] {cid:<10} {mood_id:<10} {info['requests']} req  "
                      f"{info['chars']:>4} chars  {info['seconds']:>5.1f}s  {status}{warn}", flush=True)
            except Exception as e:
                failed.append({"id": cid, "error": str(e)})
                print(f"  [{done_count:02d}/{len(todo):02d}] {cid:<10} FAILED: {e}", flush=True)

    tot_req = sum(r["requests"] for r in results)
    tot_new_req = sum(r["new_requests"] for r in results)
    tot_cached_req = sum(r["cached_requests"] for r in results)
    tot_chars = sum(r["chars"] for r in results)
    tot_new_chars = sum(r.get("new_chars", r["chars"]) for r in results)
    tot_secs = round(sum(r["seconds"] for r in results), 2)

    if not dry_run:
        ordered_ids = [e["id"] for e in entries] + (["pain_meter"] if pm and pm.get("script") else [])
        ordered = [old_items[i] for i in ordered_ids if i in old_items]
        manifest = {
            "paper_id": paper_id,
            "speaker": speaker,
            "language": language,
            "model_type": model_label,
            "calm": calm,
            "total_items": len(ordered),
            "total_requests": sum(r["requests"] for r in ordered),
            "total_chars": sum(r["chars"] for r in ordered),
            "total_seconds": round(sum(r["seconds"] for r in ordered), 2),
            "run_summary": {
                "processed": len(results),
                "failed": len(failed),
                "requests": tot_req,
                "new_requests": tot_new_req,
                "cached_requests": tot_cached_req,
                "chars": tot_chars,
                "new_chars": tot_new_chars,
                "seconds": tot_secs,
            },
            "failed": failed,
            "items": ordered,
        }
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"\nDone: {len(results)} ok, {len(failed)} failed | {tot_req} req ({tot_new_req} new, {tot_cached_req} cached) | "
          f"{tot_chars} chars ({tot_new_chars} new) | {tot_secs:.1f}s ({tot_secs / 60:.1f} min)")
    if failed:
        raise SystemExit(f"{len(failed)} chunk(s) failed: {[f['id'] for f in failed]}")
    return results


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("paper_id")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--calm", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--speaker")
    ap.add_argument("--language")
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    speak(a.paper_id, only=a.only, calm=a.calm, dry_run=a.dry_run,
          speaker=a.speaker, language=a.language, workers=a.workers)
