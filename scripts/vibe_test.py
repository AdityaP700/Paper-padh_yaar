"""Generate a 4-way A/B listening studio in data/vibe_test/ comparing flat readout vs
beat-by-beat nonchalant micro-prosody on Sarvam's expressive TTS model.

Usage:
    python scripts/vibe_test.py
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.config import DATA, env
from app.pipeline.speak import is_expressive_model, join_wavs
from app.sarvam import tts

OUT = DATA / "vibe_test"

TAKES = [
    {
        "id": "take1_aarya_v2_magnetic",
        "title": "Take 1 (v2) — Aarya Tuned (Warmer Pitch, Tighter 115ms Breaths)",
        "voice_label": "Aarya · aparna_en_companion · pitch -0.06/+0.01/-0.07 · 115ms gap",
        "speaker": "aparna_en_companion",
        "lang": "en-IN",
        "gap_ms": 115,
        "beats": [
            {
                "label": "Beat 1 · Warm close hook (pace 0.94, pitch -0.06)",
                "text": "Wait... honestly? Fine-tuning a giant G P T model... it's like rebuilding your whole house just to paint one wall.",
                "pace": 0.94,
                "pitch": -0.06,
                "loudness": 0.98,
            },
            {
                "label": "Beat 2 · Engaged insight (pace 1.00, pitch +0.01, <happy>)",
                "text": "<happy>ये पक्का है, they actually measured this! LoRA keeps the big model frozen, slips in a tiny adapter, and drops trainable parameters ten thousand times... GPU memory three times.",
                "pace": 1.00,
                "pitch": 0.01,
                "loudness": 1.04,
            },
            {
                "label": "Beat 3 · Effortless drop-off (pace 0.93, pitch -0.07, [LAUGH])",
                "text": "[LAUGH] You just swapped a massive trekking backpack for a tiny sling bag. Same trip... zero back pain.",
                "pace": 0.93,
                "pitch": -0.07,
                "loudness": 0.96,
            },
        ],
    },
    {
        "id": "take2_dev_v2_deep",
        "title": "Take 2 (v2) — Dev Baritone Fixed (Lower Pitch -0.16 / -0.11 / -0.17)",
        "voice_label": "Dev · dev_en_conversational · deep relaxed pitch · 125ms gap",
        "speaker": "dev_en_conversational",
        "lang": "en-IN",
        "gap_ms": 125,
        "beats": [
            {
                "label": "Beat 1 · Deep laid-back hook (pace 0.93, pitch -0.16)",
                "text": "Wait... honestly? Fine-tuning a giant G P T model... it's like rebuilding your whole house just to paint one wall.",
                "pace": 0.93,
                "pitch": -0.16,
                "loudness": 0.98,
            },
            {
                "label": "Beat 2 · Grounded insight (pace 0.99, pitch -0.11, <happy>)",
                "text": "<happy>ये पक्का है, they actually measured this! LoRA keeps the big model frozen, slips in a tiny adapter, and drops trainable parameters ten thousand times... GPU memory three times.",
                "pace": 0.99,
                "pitch": -0.11,
                "loudness": 1.03,
            },
            {
                "label": "Beat 3 · Chill baritone landing (pace 0.93, pitch -0.17, [LAUGH])",
                "text": "[LAUGH] You just swapped a massive trekking backpack for a tiny sling bag. Same trip... zero back pain.",
                "pace": 0.93,
                "pitch": -0.17,
                "loudness": 0.96,
            },
        ],
    },
    {
        "id": "take3_simran_chai_hinglish",
        "title": "Take 3 — Simran Winner (Conversational Hinglish · Tighter 115ms Breaths)",
        "voice_label": "Simran · simran_hi_conversation · Hinglish 3-beat arc · 115ms gap",
        "speaker": "simran_hi_conversation",
        "lang": "hi-IN",
        "gap_ms": 115,
        "beats": [
            {
                "label": "Beat 1 · Casual Hinglish hook (pace 0.94, pitch -0.03)",
                "text": "अरे सुनो... एक बड़ा सा G P T model fine-tune करना, मतलब पूरा घर तोड़ के बस एक दीवार paint करना.",
                "pace": 0.94,
                "pitch": -0.03,
                "loudness": 0.97,
            },
            {
                "label": "Beat 2 · Crisp insight (pace 1.00, pitch +0.02, <happy>)",
                "text": "<happy>ये पक्का है, they measured this! LoRA पुराने model को freeze रखता है, और trainable parameters दस हज़ार गुना कम कर देता है... और GPU memory तीन गुना.",
                "pace": 1.00,
                "pitch": 0.02,
                "loudness": 1.04,
            },
            {
                "label": "Beat 3 · Amused landing (pace 0.94, pitch -0.04, [LAUGH])",
                "text": "[LAUGH] बस बड़ा सा backpack छोड़ो, और एक छोटा sling bag उठा लो. काम वही... मेहनत आधी से भी कम.",
                "pace": 0.94,
                "pitch": -0.04,
                "loudness": 0.96,
            },
        ],
    },
]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    model = env("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    expressive = is_expressive_model(model)

    # Copy current baseline LoRA cl01 for direct A/B comparison (0 API calls)
    baseline_src = ROOT / "frontend" / "public" / "papers" / "lora" / "audio" / "cl01.mp3"
    baseline_dst = OUT / "baseline_cl01.mp3"
    if baseline_src.is_file():
        shutil.copyfile(baseline_src, baseline_dst)

    cards_html = []
    if baseline_dst.is_file():
        cards_html.append(
            """
            <article class="card" style="background:#fdf9ef;">
              <div class="kicker">BASELINE · CURRENT PRODUCTION</div>
              <h2>Current LoRA Chapter 1 (Flat single-pass)</h2>
              <p class="meta">Aarya · single pace/pitch across whole paragraph</p>
              <audio controls preload="metadata" src="baseline_cl01.mp3"></audio>
            </article>
            """
        )

    colors = ["#d5ee84", "#a9d6ff", "#ffe083"]
    for idx, take in enumerate(TAKES):
        clips = []
        beat_notes = []
        for b in take["beats"]:
            txt = b["text"]
            if not expressive:
                txt = txt.replace("<happy>", "").replace("[LAUGH]", "").strip()
            body = {
                "text": txt,
                "language_code": take["lang"],
                "model": model,
                "speaker": take["speaker"],
                "pace": b["pace"],
                "pitch": b["pitch"],
                "loudness": b["loudness"],
                "enable_preprocessing": True,
                "speech_sample_rate": 22050,
                "output_audio_codec": "wav",
            }
            wav, info = tts(body)
            clips.append(wav)
            beat_notes.append(f"<li><strong>{b['label']}:</strong> {b['text']}</li>")
            print(f"  {take['id']} | {b['label'][:28]:<28} | cached={info.get('cached')} | len={len(wav)}")

        combined = join_wavs(clips, gap_ms=take.get("gap_ms", 120))
        wav_name = f"{take['id']}.wav"
        (OUT / wav_name).write_bytes(combined)
        cards_html.append(
            f"""
            <article class="card" style="background:{colors[idx % len(colors)]};">
              <div class="kicker">NONCHALANT STUDIO TEST · {idx + 1} OF {len(TAKES)}</div>
              <h2>{take['title']}</h2>
              <p class="meta">{take['voice_label']}</p>
              <audio controls preload="metadata" src="{wav_name}"></audio>
              <ul>{''.join(beat_notes)}</ul>
            </article>
            """
        )

    html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Paper Padh, Yaar — Nonchalant Voice A/B Studio</title>
  <style>
    body {{
      margin: 0; padding: 32px 20px 64px;
      background: #fdf9ef; color: #09090b;
      font-family: system-ui, -apple-system, sans-serif;
    }}
    main {{ max-width: 820px; margin: 0 auto; }}
    h1 {{ font-family: Georgia, serif; font-size: 36px; margin: 0 0 8px; letter-spacing: -0.02em; }}
    .sub {{ color: #55555c; margin: 0 0 28px; font-size: 15px; }}
    .grid {{ display: grid; gap: 18px; }}
    .card {{
      border: 1.5px solid #09090b; border-radius: 18px; padding: 20px;
      box-shadow: 0 6px 0 #09090b;
    }}
    .kicker {{ font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; font-weight: 700; opacity: 0.75; }}
    .card h2 {{ font-family: Georgia, serif; font-size: 22px; margin: 6px 0 4px; }}
    .meta {{ font-size: 12px; color: #333; margin: 0 0 12px; }}
    audio {{ width: 100%; height: 42px; }}
    ul {{ margin: 12px 0 0; padding-left: 18px; font-size: 13px; line-height: 1.55; }}
    li {{ margin-bottom: 4px; }}
  </style>
</head>
<body>
  <main>
    <h1>Nonchalant Voice A/B Studio</h1>
    <p class="sub">Compare flat single-pass readout against 3-beat micro-prosody arcs (casual hook → crisp insight → amused drop-off) on Sarvam's latest expressive TTS model.</p>
    <div class="grid">
      {''.join(cards_html)}
    </div>
  </main>
</body>
</html>"""
    (OUT / "index.html").write_text(html, encoding="utf-8")
    print(f"\nReady -> {OUT / 'index.html'}")


if __name__ == "__main__":
    main()
