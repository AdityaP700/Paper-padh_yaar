"""Run automated 3-layer multilingual QA (Linter + Sarvam Prism + Saaras STT round-trip).

Usage:
    python scripts/audit_multilingual.py
"""

from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import server
from app.language_qa import lint_naturalness, prism_naturalness, verify_audio_roundtrip


def main():
    story = json.loads((ROOT / "frontend" / "public" / "story" / "paper.json").read_text(encoding="utf-8"))
    # s2 ("The problem: a long queue") — exact clip reviewed by native Telugu speaker.
    piece = story["pieces"][1]
    langs = ("te-IN", "ta-IN", "bn-IN")

    rows = []
    print(f"Auditing '{story['title']}' — {piece['id']} ({piece['section']})\n")
    for lg in langs:
        res = server._generate_read_lang(
            story["title"], piece["section"], piece["text"], lg, certainty_level=None, calm=False
        )
        text = res["text"]
        lint_issues = lint_naturalness(text, lg)
        prism = prism_naturalness(text, lg)
        wav_b64 = res["audio"].split(",", 1)[1]
        wav_bytes = base64.b64decode(wav_b64)
        rt = verify_audio_roundtrip(text, wav_bytes, lg)
        row = {
            "lang": lg,
            "voice": res["voice"],
            "duration": res["duration"],
            "lint_issues": lint_issues,
            "prism_choice": prism["choice"],
            "prism_prob": prism["natural_prob"],
            "saaras_similarity": rt["similarity"],
            "missing_nums": rt["missing_nums"],
            "passed": (not lint_issues) and prism["passed"] and rt["passed"],
            "script": text,
            "heard": rt["heard"],
        }
        rows.append(row)
        status = "PASS" if row["passed"] else "CHECK"
        print(
            f"[{status}] {lg} | voice={row['voice']} | dur={row['duration']}s | "
            f"lint={len(lint_issues)} | prism={row['prism_choice']}({row['prism_prob']}) | "
            f"saaras_sim={row['saaras_similarity']}"
        )
        print(f"   script: {text}")
        print(f"   saaras: {rt['heard']}\n")

    out_path = ROOT / "data" / "_cache" / "multilingual_qa_report.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Saved report -> {out_path}")


if __name__ == "__main__":
    main()
