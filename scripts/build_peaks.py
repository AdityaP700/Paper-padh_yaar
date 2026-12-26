"""Precompute 200-bin real audio peaks and exact durations from MP3 files for the Next.js reader.

    python scripts/build_peaks.py

Copies web/story and web/full into frontend/public/ and writes peaks.json (200 bins per clip,
normalized to [0, 1], rounded to 2 decimal places) plus exact durations in seconds.
"""

import array
import json
import shutil
import subprocess
from pathlib import Path

import imageio_ffmpeg

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
PUBLIC = ROOT / "frontend" / "public"
BINS = 200
SAMPLE_RATE = 16000


def mp3_peaks_and_duration(mp3_path: Path, ffmpeg_exe: str):
    proc = subprocess.run(
        [ffmpeg_exe, "-loglevel", "error", "-i", str(mp3_path),
         "-f", "s16le", "-acodec", "pcm_s16le", "-ac", "1", "-ar", str(SAMPLE_RATE), "pipe:1"],
        capture_output=True,
        check=True,
    )
    samples = array.array("h")
    samples.frombytes(proc.stdout)
    n = len(samples)
    if n == 0:
        return [0.0] * BINS, 0.0
    duration = round(n / SAMPLE_RATE, 2)
    step = n / BINS
    raw = []
    for i in range(BINS):
        a = int(i * step)
        b = max(a + 1, int((i + 1) * step))
        chunk = samples[a:b]
        peak = max((abs(s) for s in chunk), default=0)
        raw.append(peak)
    mx = max(raw) or 1
    peaks = [round(v / mx, 2) for v in raw]
    return peaks, duration


def process_folder(name: str, ffmpeg_exe: str):
    src = WEB / name
    dst = PUBLIC / name
    if not src.exists():
        return
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst)

    audio_dir = dst / "audio"
    peaks_map = {}
    durations_map = {}
    for mp3 in sorted(audio_dir.glob("*.mp3")):
        key = f"audio/{mp3.name}"
        peaks, dur = mp3_peaks_and_duration(mp3, ffmpeg_exe)
        peaks_map[key] = peaks
        durations_map[key] = dur

    out_path = dst / "peaks.json"
    payload = {"bins": BINS, "peaks": peaks_map, "durations": durations_map}
    out_path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    size_kb = out_path.stat().st_size / 1024
    print(f"{name}: {len(peaks_map)} clips -> {out_path.relative_to(ROOT)} ({out_path.stat().st_size} bytes, {size_kb:.1f} KB)")


def main():
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    PUBLIC.mkdir(parents=True, exist_ok=True)
    for folder in ("story", "full"):
        process_folder(folder, ffmpeg_exe)


if __name__ == "__main__":
    main()
