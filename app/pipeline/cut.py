"""Story cut: a short, hand-written version of a paper for the web player.

    python -m app.pipeline.cut attention --dry-run     # check scripts, count characters, no API call
    python -m app.pipeline.cut attention --only s4     # hear one piece first
    python -m app.pipeline.cut attention               # everything

Reads cuts/<paper_id>.json, writes web/story/paper.json and web/story/audio/. The mood changes
inside a piece: every part has its own mood. TTS requests are cached, so a rerun costs nothing.
"""

import argparse
import json
import shutil
import subprocess

from app.config import ROOT, env
from app.pipeline.speak import MOODS, is_expressive_model, join_wavs, speak_one
from app.speakable import problems

GAP_MS = 350
LOUD = {"scream"}  # moods that get a second, calm recording


def find_ffmpeg():
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        return None


def save_audio(wav_bytes, folder, name):
    """Save as mono 64 kbps MP3, or WAV when ffmpeg is missing. Returns the file name."""
    folder.mkdir(parents=True, exist_ok=True)
    exe = find_ffmpeg()
    if not exe:
        (folder / f"{name}.wav").write_bytes(wav_bytes)
        return f"{name}.wav"
    subprocess.run([exe, "-y", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-b:a", "64k",
                    "-map_metadata", "-1", str(folder / f"{name}.mp3")], input=wav_bytes, check=True)
    return f"{name}.mp3"


def clips_of(piece):
    """Yield (name, parts) for every recording a piece needs."""
    yield piece["id"], piece["parts"]
    if "again" in piece:
        yield f"{piece['id']}_again", [piece["again"]]
    if "quiz" in piece:
        q = piece["quiz"]
        spoken = " ".join(f"{n}. {o}." for n, o in zip(("One", "Two", "Three"), q["options"]))
        yield f"{piece['id']}_q", [["curious", q["q"]], ["chill", spoken]]
        yield f"{piece['id']}_right", [q["right"]]
        yield f"{piece['id']}_wrong", [q["wrong"]]


def check(cut):
    bad = []
    for piece in cut["pieces"]:
        for name, parts in clips_of(piece):
            for mood, text in parts:
                if mood not in MOODS:
                    bad.append(f"{name}: unknown mood {mood}")
                bad += [f"{name}: {p}" for p in problems(text)]
        if "quiz" in piece and not 0 <= piece["quiz"]["answer"] < len(piece["quiz"]["options"]) <= 3:
            bad.append(f"{piece['id']}: quiz needs up to 3 options and a valid answer")
    return bad


def build(paper_id, only=None, dry_run=False):
    cut = json.loads((ROOT / "cuts" / f"{paper_id}.json").read_text(encoding="utf-8"))
    bad = check(cut)
    if bad:
        raise SystemExit("Fix these first:\n  " + "\n  ".join(bad))

    model = env("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    speaker = env("SARVAM_TTS_SPEAKER", "aparna_en_companion")
    language = env("SARVAM_TTS_LANGUAGE", "en-IN")
    expressive = is_expressive_model(model)
    out = ROOT / "web" / "story"
    total = {"requests": 0, "new_requests": 0, "chars": 0, "seconds": 0.0}

    def record(name, parts, calm=False):
        wavs = []
        for mood, text in parts:
            wav, info = speak_one(name, text, mood, model, speaker, language, expressive,
                                  calm=calm, dry_run=dry_run)
            wavs.append(wav)
            for k in total:
                total[k] += info[k]
            for w in info["warnings"]:
                print(f"  {name}: WARNING {w}")
        print(f"  {name}{' (calm)' if calm else ''}", flush=True)
        if dry_run:
            return None
        return "audio/" + save_audio(join_wavs(wavs, GAP_MS), out / "audio", name + ("_calm" if calm else ""))

    pieces = []
    for p in cut["pieces"]:
        if only and p["id"] not in only:
            continue
        made = {}
        for name, parts in clips_of(p):
            clip = {"text": " ".join(t for _, t in parts), "audio": record(name, parts)}
            if any(m in LOUD for m, _ in parts):
                clip["calm"] = record(name, parts, calm=True)
            made[name] = clip
        i = p["id"]
        piece = {"id": i, "section": p["section"], "mood": p["parts"][0][0], "level": p["level"], **made[i]}
        if "again" in p:
            piece["again"] = made[f"{i}_again"]
        if "quiz" in p:
            q = p["quiz"]
            piece["quiz"] = {"q": q["q"], "options": q["options"], "answer": q["answer"],
                             "audio": made[f"{i}_q"]["audio"], "right": made[f"{i}_right"], "wrong": made[f"{i}_wrong"]}
        if "notes" in p:
            piece["notes"] = p["notes"]
        pieces.append(piece)

    print(f"\n{total['requests']} requests ({total['new_requests']} new), {total['chars']} characters, "
          f"{total['seconds'] / 60:.1f} min of audio")
    if dry_run:
        print("Dry run: nothing was sent or written.")
    elif only:
        print(f"Partial run: listen in {out / 'audio'}. paper.json is written only by a full run.")
    else:
        (out / "paper.json").write_text(json.dumps(
            {"id": cut["id"], "title": cut["title"], "lang": cut["lang"], "pieces": pieces},
            ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"Ready: {out / 'paper.json'}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("paper_id")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    build(a.paper_id, a.only, a.dry_run)
