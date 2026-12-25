"""Say one chunk's script in several voices, on Flash and on the expressive model, before choosing.

    python scripts/compare_chunk.py attention c022 --expressive-model <id from .env>

Output: data/voice_compare/<paper>_<chunk>/<voice>_<flash|expressive>.wav, index.html, costs.md.
The expressive model's id is passed in, never written in code.
"""

import argparse
import html
import io
import json
import re
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.config import DATA, env  # noqa: E402
from app.sarvam import tts  # noqa: E402

VOICES = ["ishita_enhi_companion", "shubh_enhi_companion", "aparna_en_companion"]
FLASH = "bulbul:v4-flash"
FLASH_RS_PER_1000 = 2.00   # Sarvam pricing page, pay as you go, checked 2026-12-25
EXPRESSIVE_LIMIT = 500     # characters per request, tags included
MOODS = {m["id"]: m for m in json.loads((ROOT / "moods.json").read_text(encoding="utf-8"))}


def split_sentences(text, limit):
    parts, cur = [], ""
    for s in re.split(r"(?<=[.!?।])\s+", text.strip()):
        if cur and len(cur) + 1 + len(s) > limit:
            parts.append(cur)
            cur = s
        else:
            cur = f"{cur} {s}".strip()
    return parts + [cur]


def join_wavs(clips, gap_ms=250):
    out = io.BytesIO()
    with wave.open(io.BytesIO(clips[0])) as w0:
        params = w0.getparams()
    with wave.open(out, "wb") as w:
        w.setparams(params)
        silence = b"\x00" * int(params.framerate * gap_ms / 1000) * params.sampwidth * params.nchannels
        for i, c in enumerate(clips):
            with wave.open(io.BytesIO(c)) as r:
                assert r.getparams()[:3] == params[:3], "clips differ in format"
                if i:
                    w.writeframes(silence)
                w.writeframes(r.readframes(r.getnframes()))
    return out.getvalue()


def seconds(wav):
    with wave.open(io.BytesIO(wav)) as w:
        return w.getnframes() / w.getframerate()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("paper_id")
    ap.add_argument("chunk_id")
    ap.add_argument("--expressive-model", required=True)
    ap.add_argument("--language", default=env("SARVAM_TTS_LANGUAGE", "en-IN"))
    a = ap.parse_args()

    pdir = DATA / a.paper_id
    script = next(s for s in json.loads((pdir / "script.json").read_text(encoding="utf-8"))["scripts"]
                  if s["id"] == a.chunk_id)["script"]
    mood_id = next(m for m in json.loads((pdir / "mood.json").read_text(encoding="utf-8"))["moods"]
                   if m["id"] == a.chunk_id)["mood"]
    mood = MOODS[mood_id]
    tag = (re.match(r"<\w+>", mood["tagged"]) or [""])[0]  # the mood's emotion tag, if it has one
    settings = {"pace": mood["pace"], "pitch": mood["pitch"], "loudness": min(mood["loudness"], 1.5)}

    out = DATA / "voice_compare" / f"{a.paper_id}_{a.chunk_id}"
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    for voice in VOICES:
        for label, model in (("flash", FLASH), ("expressive", a.expressive_model)):
            if label == "flash":
                texts = [script]
            else:  # repeat the emotion tag at the start of each part, as the model's guide says
                texts = [tag + p for p in split_sentences(script, EXPRESSIVE_LIMIT - len(tag))]
            clips, infos = [], []
            for t in texts:
                body = {"text": t, "language_code": a.language, "model": model, "speaker": voice,
                        **settings, "enable_preprocessing": True, "speech_sample_rate": 22050,
                        "output_audio_codec": "wav"}
                if label == "flash":
                    body["temperature"] = mood["temperature"]
                wav, info = tts(body)
                clips.append(wav)
                infos.append(info)
            wav = join_wavs(clips) if len(clips) > 1 else clips[0]
            name = f"{voice}_{label}.wav"
            (out / name).write_bytes(wav)
            chars = sum(len(t) for t in texts)
            cost = f"₹{chars * FLASH_RS_PER_1000 / 1000:.2f}" if label == "flash" else "not published"
            warnings = [w for i in infos for w in (i.get("warnings") or [])]
            rows.append({"voice": voice, "model": label, "requests": len(texts), "chars": chars,
                         "cost": cost, "seconds": round(seconds(wav), 1), "file": name,
                         "warnings": warnings, "extra_fields": sorted({k for i in infos for k in i} - {"request_id", "cached", "warnings"})})
            print(f"{voice:<24} {label:<10} {len(texts)} req  {chars} chars  {cost:<14} {seconds(wav):.1f}s"
                  f"  {'cached' if all(i['cached'] for i in infos) else 'new'}  {warnings or ''}")

    lines = [f"# Voice comparison: {a.paper_id} {a.chunk_id} (mood {mood_id}, tag {tag or 'none'})", "",
             f"Settings from the mood: {settings}. Flash also gets temperature {mood['temperature']}.", "",
             "| Voice | Model | Requests | Characters | Cost | Length |", "|---|---|---|---|---|---|"]
    lines += [f"| {r['voice']} | {r['model']} | {r['requests']} | {r['chars']} | {r['cost']} | {r['seconds']} s |" for r in rows]
    (out / "costs.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    cells = "".join(f"<tr><th scope='row'>{html.escape(r['voice'])}</th><td>{r['model']}</td><td>{r['cost']}</td>"
                    f"<td>{r['seconds']} s</td><td><audio controls preload='none' src='{r['file']}' "
                    f"aria-label='{html.escape(r['voice'])} {r['model']}'></audio></td></tr>" for r in rows)
    (out / "index.html").write_text(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Chunk voice comparison</title>
<style>:root{{color-scheme:light dark}} body{{font:1.1rem/1.5 system-ui,sans-serif;max-width:52rem;margin:0 auto;padding:1rem}}
td,th{{padding:.4rem;border-bottom:1px solid #8886;text-align:left}} :focus-visible{{outline:3px solid #f5a623}}</style></head>
<body><h1>{html.escape(a.chunk_id)}: one script, six voices</h1><p>{html.escape(script)}</p>
<table><thead><tr><th>Voice</th><th>Model</th><th>Cost</th><th>Length</th><th>Listen</th></tr></thead><tbody>{cells}</tbody></table>
</body></html>""", encoding="utf-8")
    print(f"\nListen: {out / 'index.html'}")
    if any(r["extra_fields"] for r in rows):
        print("Response fields besides audio:", {r["model"]: r["extra_fields"] for r in rows})


if __name__ == "__main__":
    main()
