"""Export the full recorded paper for the web player. No API calls.

    python -m app.pipeline.export attention

Reads script.json, mood.json and audio/, writes web/full/paper.json and web/full/audio/.
"""

import json
import sys

from app.config import ROOT, paper_dir
from app.pipeline.cut import save_audio

# Results tables to play as notes. Values are BLEU, English to German, from Table 2 of the paper.
NOTES = {"attention": {"c055": [
    ["ByteNet", 23.75], ["GNMT with RL", 24.6], ["ConvS2S", 25.16], ["MoE", 26.03],
    ["GNMT ensemble", 26.3], ["ConvS2S ensemble", 26.36], ["Transformer base", 27.3], ["Transformer big", 28.4]]}}


def export(paper_id):
    src, out = paper_dir(paper_id), ROOT / "web" / "full"
    load = lambda name: json.loads((src / name).read_text(encoding="utf-8"))
    scripts = {s["id"]: s for s in load("script.json")["scripts"]}
    moods = load("mood.json")
    pieces = []
    items = [(m["id"], scripts[m["id"]]["section"], m["mood"], m["level"], scripts[m["id"]]["script"]) for m in moods["moods"]]
    if moods.get("pain_meter"):
        items.append(("pain_meter", "Pain meter", "recap", 1, moods["pain_meter"]["script"]))
    for cid, section, mood, level, text in items:
        wav = src / "audio" / f"{cid}.wav"
        if not wav.exists():
            raise SystemExit(f"Missing recording: {wav}")
        piece = {"id": cid, "section": section, "mood": mood, "level": level, "text": text,
                 "audio": "audio/" + save_audio(wav.read_bytes(), out / "audio", cid)}
        if cid in NOTES.get(paper_id, {}):
            piece["notes"] = NOTES[paper_id][cid]
        pieces.append(piece)
    title = load("chunks.json")["title"]
    (out / "paper.json").write_text(json.dumps({"id": paper_id, "title": title, "lang": "en-IN", "pieces": pieces},
                                               ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(pieces)} pieces in {out}")


if __name__ == "__main__":
    export(sys.argv[1])
