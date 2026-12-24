"""Step 1: say one sample line per mood and save each as audio.

Usage:
    python scripts/voice_test.py                 # all moods, settings from .env
    python scripts/voice_test.py --only chill wow
    python scripts/voice_test.py --speaker ishita_enhi_companion
    python scripts/voice_test.py --dry-run       # show requests, call nothing
    python scripts/voice_test.py --model <id> --tags --label expressive   # tagged lines

Audio is cached by a hash of the exact request body, so a second run never pays again.
Output: data/voice_test/<speaker>_<language>/<mood>.wav, plus listen.html and listening_sheet.md.
"""

import argparse
import base64
import hashlib
import html
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.hinglish import problems  # noqa: E402
TTS_URL = "https://api.sarvam.ai/text-to-speech"
CACHE = ROOT / "data" / "_cache" / "tts"
LOUDNESS_CAP = 1.5  # hard cap for listener safety, below the API maximum of 2.5
RANGES = {"pace": (0.5, 2.0), "pitch": (-0.5, 0.5), "loudness": (0.1, LOUDNESS_CAP), "temperature": (0.01, 1.0)}


def load_env():
    path = ROOT / ".env"
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


def clamp(name, value):
    lo, hi = RANGES[name]
    return max(lo, min(hi, value))


def body_for(mood, model, speaker, language, tags=False):
    return {
        "text": mood["tagged"] if tags else mood["sample"],
        "language_code": language,
        "model": model,
        "speaker": speaker,
        "pace": clamp("pace", mood["pace"]),
        "pitch": clamp("pitch", mood["pitch"]),
        "loudness": clamp("loudness", mood["loudness"]),
        "temperature": clamp("temperature", mood["temperature"]),
        "enable_preprocessing": True,
        "speech_sample_rate": 22050,
        "output_audio_codec": "wav",
    }


def cache_key(body):
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode("utf-8")).hexdigest()


def call_tts(body, key):
    data = json.dumps(body).encode("utf-8")
    for attempt in range(3):
        req = urllib.request.Request(
            TTS_URL, data=data, method="POST",
            headers={"api-subscription-key": key, "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")
            if e.code in (429, 503, 504) and attempt < 2:
                wait = int(e.headers.get("Retry-After") or 2 ** (attempt + 1))
                print(f"  busy ({e.code}), retrying in {wait}s")
                time.sleep(wait)
                continue
            raise SystemExit(f"TTS failed with {e.code}: {detail[:800]}")


def synth(body, key, log):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{cache_key(body)}.wav"
    if path.exists():
        return path, True
    resp = call_tts(body, key)
    path.write_bytes(base64.b64decode("".join(resp["audios"])))
    log.append({"request_id": resp.get("request_id"), "warnings": resp.get("warnings"), "text": body["text"]})
    return path, False


def write_sheets(out, moods, rows, speaker, language):
    cards = "\n".join(
        f"""<section><h2>{i}. {html.escape(m['id'])}</h2>
<p>When: {html.escape(m['when'])}. Earcon (later): {html.escape(m['earcon'])}.</p>
<p lang="en">&ldquo;{html.escape(b['text'])}&rdquo;</p>
<p>pace {b['pace']}, pitch {b['pitch']}, loudness {b['loudness']}, temperature {b['temperature']}</p>
<audio controls preload="none" src="{html.escape(m['id'])}.wav" aria-label="Sample for mood {html.escape(m['id'])}"></audio>
</section>"""
        for i, (m, b) in enumerate(zip(moods, rows), 1)
    )
    (out / "listen.html").write_text(f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mood voice test</title>
<style>
:root {{ color-scheme: light dark; --bg:#fff; --fg:#111; --line:#bbb; }}
@media (prefers-color-scheme: dark) {{ :root {{ --bg:#111; --fg:#f2f2f2; --line:#555; }} }}
body {{ background:var(--bg); color:var(--fg); font:1.15rem/1.5 system-ui,sans-serif; max-width:46rem; margin:0 auto; padding:1rem; }}
section {{ border-top:1px solid var(--line); padding:.75rem 0; }}
h2 {{ margin:.2rem 0; font-size:1.3rem; }}
audio {{ width:100%; }}
:focus-visible {{ outline:3px solid #f5a623; outline-offset:2px; }}
</style></head><body>
<h1>Mood voice test</h1>
<p>Voice {html.escape(speaker)}, language {html.escape(language)}. Press Tab to move between players and Space to play. Mark results in listening_sheet.md.</p>
{cards}
</body></html>
""", encoding="utf-8")

    sheet = out / "listening_sheet.md"
    # Never overwrite marks a human already made: only append rows for moods not listed yet.
    text = sheet.read_text(encoding="utf-8") if sheet.exists() else "\n".join([
        f"# Listening sheet: {speaker}, {language}", "",
        "For each mood, write y if it sounds clearly different from a plain read, n if not, ~ if slightly.",
        "Add a note when it sounds wrong (robotic, clipped, too loud, mispronounced).", "",
        "| # | Mood | Sounds different? | Note |", "|---|---|---|---|",
    ]) + "\n"
    for i, m in enumerate(moods, 1):
        if f"| {m['id']} |" not in text:
            text += f"| {i} | {m['id']} |  |  |\n"
    sheet.write_text(text, encoding="utf-8")


def write_index(root, moods):
    """One page comparing every voice folder, mood by mood."""
    runs = sorted(d.name for d in root.iterdir() if d.is_dir())
    head = "".join(f"<th scope='col'>{html.escape(r)}</th>" for r in runs)
    body = ""
    for m in moods:
        cells = "".join(
            f"<td><audio controls preload='none' src='{html.escape(r)}/{m['id']}.wav' "
            f"aria-label='{html.escape(m['id'])}, {html.escape(r)}'></audio></td>"
            if (root / r / f"{m['id']}.wav").exists() else "<td>not made</td>"
            for r in runs
        )
        body += f"<tr><th scope='row'>{html.escape(m['id'])}<br><small>{html.escape(m['when'])}</small></th>{cells}</tr>\n"
    (root / "index.html").write_text(f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Voice comparison</title>
<style>
:root {{ color-scheme: light dark; --bg:#fff; --fg:#111; --line:#bbb; }}
@media (prefers-color-scheme: dark) {{ :root {{ --bg:#111; --fg:#f2f2f2; --line:#555; }} }}
body {{ background:var(--bg); color:var(--fg); font:1rem/1.4 system-ui,sans-serif; margin:0; padding:1rem; }}
table {{ border-collapse:collapse; }} th, td {{ border:1px solid var(--line); padding:.4rem; text-align:left; vertical-align:top; }}
audio {{ width:14rem; }} :focus-visible {{ outline:3px solid #f5a623; outline-offset:2px; }}
</style></head><body>
<h1>Voice comparison</h1>
<p>Each row is a mood, each column a voice run. Mark results in each run's listening_sheet.md.</p>
<div style="overflow-x:auto"><table><thead><tr><th scope="col">Mood</th>{head}</tr></thead><tbody>
{body}</tbody></table></div>
</body></html>
""", encoding="utf-8")


def main():
    load_env()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", default=os.environ.get("SARVAM_TTS_MODEL", "bulbul:v4-flash"))
    ap.add_argument("--speaker", default=os.environ.get("SARVAM_TTS_SPEAKER", "aparna_en_companion"))
    ap.add_argument("--language", default=os.environ.get("SARVAM_TTS_LANGUAGE", "en-IN"))
    ap.add_argument("--label", help="output folder name (default: speaker_language)")
    ap.add_argument("--only", nargs="*", help="mood ids to run")
    ap.add_argument("--tags", action="store_true", help="send the tagged line (for the expressive model)")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    all_moods = moods = json.loads((ROOT / "moods.json").read_text(encoding="utf-8"))
    if args.only:
        unknown = set(args.only) - {m["id"] for m in moods}
        if unknown:
            raise SystemExit(f"Unknown mood ids: {', '.join(sorted(unknown))}")
        moods = [m for m in moods if m["id"] in args.only]

    for m in moods:
        for p in problems(m["tagged"] if args.tags else m["sample"]):
            print(f"style ({m['id']}): {p}")
    rows = [body_for(m, args.model, args.speaker, args.language, args.tags) for m in moods]
    if args.dry_run:
        for b in rows:
            print(json.dumps(b, ensure_ascii=False))
        return

    key = os.environ.get("SARVAM_API_KEY")
    if not key:
        raise SystemExit("SARVAM_API_KEY is not set. Copy .env.example to .env and add your key.")

    out = ROOT / "data" / "voice_test" / (args.label or f"{args.speaker}_{args.language}")
    out.mkdir(parents=True, exist_ok=True)
    log = []
    for m, b in zip(moods, rows):
        src, cached = synth(b, key, log)
        (out / f"{m['id']}.wav").write_bytes(src.read_bytes())
        print(f"{m['id']:<12} {'cached' if cached else 'new   '}  {out.name}/{m['id']}.wav")

    if log:
        with open(out / "requests.jsonl", "a", encoding="utf-8") as f:
            for entry in log:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        warned = [e for e in log if e.get("warnings")]
        for e in warned:
            print(f"warning ({e['request_id']}): {e['warnings']}")
    done = [m for m in all_moods if (out / f"{m['id']}.wav").exists()]
    write_sheets(out, done, [body_for(m, args.model, args.speaker, args.language, args.tags) for m in done],
                 args.speaker, args.language)
    write_index(out.parent, all_moods)
    print(f"\nCompare: {out.parent / 'index.html'}")
    print(f"Listen: {out / 'listen.html'}\nMark:   {out / 'listening_sheet.md'}")


if __name__ == "__main__":
    sys.exit(main())
