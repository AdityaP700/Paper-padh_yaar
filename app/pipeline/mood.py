"""Stage 4, mood: a final mood and difficulty for every spoken chunk, and the pain meter.

    python -m app.pipeline.mood attention

The script stage suggests a mood; a few fixed rules override it where the kind of chunk decides
the moment. Reads chunks.json and script.json, writes mood.json.
"""

import argparse
import json
import re
from collections import Counter

from app.config import ROOT, paper_dir
from app.speakable import problems

MOODS = {m["id"]: m for m in json.loads((ROOT / "moods.json").read_text(encoding="utf-8"))}
HARD = {"ruko", "arre_yaar", "scream", "grind", "trick", "wow"}
RESULTS = re.compile(r"BLEU|F1|score|result|achiev|outperform|accuracy|perplexity", re.I)
FALLBACK = {"equation": "ruko", "table": "commentary", "figure": "curious", "chart": "curious",
            "footnote": "whisper", "title": "chill", "authors": "chill"}


def equation_level(latex):
    """Difficulty from the equation's structure: fractions, roots, powers, indices, min and max."""
    score = (2 * len(re.findall(r"\\frac|\\sqrt", latex)) + latex.count("^") + latex.count("_") / 2
             + len(re.findall(r"\\?\b(min|max|sum|prod|log|exp|sin|cos)\b", latex)))
    return 3 if score < 3 else 4 if score < 6 else 5


def decide(chunk, s):
    mood, level, source = s.get("mood_suggested"), s.get("level"), "script"
    if mood not in MOODS:
        mood, source = FALLBACK.get(chunk["kind"], "chill"), "fallback"
    try:
        level = max(1, min(5, int(level)))
    except (TypeError, ValueError):
        level = 2
    kind = chunk["kind"]
    if kind == "footnote":
        mood, source = "whisper", "rule"
    elif kind == "table" and RESULTS.search(chunk.get("caption", "")):
        mood, source = "commentary", "rule"
    elif kind == "equation":
        level = max(level, equation_level(chunk["latex"]))
        if mood not in HARD:
            mood, source = ("arre_yaar" if level >= 4 else "ruko"), "rule"
    elif chunk.get("section") and re.match(r"(appendix|attention visualizations)", chunk["section"], re.I) \
            and kind == "paragraph":
        mood, source = "whisper", "rule"
    return mood, level, source


def pain_meter(entries, chunks):
    by_id = {c["id"]: c for c in chunks}
    # Only checked scripts with a named hard idea can be on the meter.
    pool = [e for e in entries if not e["flagged"] and e["hard_part"]] or entries
    ranked = sorted(pool, key=lambda e: (-e["level"], by_id[e["id"]]["kind"] != "equation", e["id"]))
    top = []
    for e in ranked:  # one item per section, so the meter covers three different places
        name = e["hard_part"] or by_id[e["id"]]["section"]
        if by_id[e["id"]]["section"] not in {by_id[t["id"]]["section"] for t in top}:
            top.append({"id": e["id"], "name": name, "level": e["level"],
                        "section": re.sub(r"^[\d.]+\s*", "", by_id[e["id"]]["section"])})
        if len(top) == 3:
            break
    words = ["One", "Two", "Three"]
    parts = [f"{words[i]}, {t['name']}, in the part about {t['section']}." for i, t in enumerate(top)]
    script = "Pain meter time. The three hardest parts of this paper were these. " + " ".join(parts) + \
             " If any of them still feels heavy, go back and press question mark there."
    return {"items": top, "script": script, "problems": problems(script)}


def write_review(out, chunks, scripts, entries, meter):
    """A readable file of everything the voice will say, for a human to check before audio is made."""
    by_id = {e["id"]: e for e in entries}
    lines, section = [f"# What the voice will say", "",
                      "Mood and level are shown before each chunk. Skipped chunks are not spoken.", ""], None
    for c in chunks:
        s = scripts.get(c["id"])
        if not s:
            continue
        if c["section"] != section:
            section = c["section"]
            lines += [f"## {section}", ""]
        e = by_id.get(c["id"])
        if not e:
            lines += [f"- {c['id']} ({c['kind']}): skipped", ""]
            continue
        flag = f" **FLAGGED: {'; '.join(s['problems'])}**" if s["problems"] else ""
        lines += [f"**{c['id']}** {c['kind']} · {e['mood']} · level {e['level']}{flag}", "", s["script"], ""]
    lines += ["## Pain meter", "", meter["script"], ""]
    (out / "script_review.md").write_text("\n".join(lines), encoding="utf-8")


def mood(paper_id):
    out = paper_dir(paper_id)
    chunks = json.loads((out / "chunks.json").read_text(encoding="utf-8"))["chunks"]
    scripts = {s["id"]: s for s in json.loads((out / "script.json").read_text(encoding="utf-8"))["scripts"]}
    entries = []
    for c in chunks:
        s = scripts.get(c["id"])
        if not s or s["skip"] or not s["script"]:
            continue
        m, level, source = decide(c, s)
        entries.append({"id": c["id"], "mood": m, "level": level, "source": source,
                        "hard_part": s.get("hard_part", ""), "flagged": bool(s["problems"])})
    if entries:  # the last thing the listener hears is the end of the paper
        entries[-1].update(mood="proud", source="rule")
    meter = pain_meter(entries, chunks)
    result = {"paper_id": paper_id, "moods": entries, "pain_meter": meter}
    (out / "mood.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")

    write_review(out, chunks, scripts, entries, meter)
    counts = Counter(e["mood"] for e in entries)
    print(f"{len(entries)} spoken chunks. Moods: {dict(counts.most_common())}")
    print(f"Unused moods: {sorted(set(MOODS) - set(counts))}")
    print(f"Levels: {dict(sorted(Counter(e['level'] for e in entries).items()))}")
    print("Pain meter:", meter["script"], meter["problems"] or "")
    return result


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("paper_id")
    mood(ap.parse_args().paper_id)
