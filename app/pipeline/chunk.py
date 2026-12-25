"""Stage 2, chunk: one idea per chunk, in reading order, grouped by section.

    python -m app.pipeline.chunk attention

Reads parsed.json, writes chunks.json. A chunk's source text stays short enough that its
spoken script fits in one TTS request (2,500 characters).
"""

import argparse
import json
import re

from app.config import paper_dir

MAX_SOURCE = 1400   # characters of paper text per chunk; the script is usually longer
MIN_MERGE = 350     # short neighbouring paragraphs in one section are merged
SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[A-Z(])")


def split_long(text):
    """Split a long paragraph at sentence ends into pieces under MAX_SOURCE."""
    parts, cur = [], ""
    for s in SENTENCE.split(text):
        if cur and len(cur) + len(s) + 1 > MAX_SOURCE:
            parts.append(cur)
            cur = s
        else:
            cur = f"{cur} {s}".strip()
    return parts + ([cur] if cur else [])


def chunk(paper_id):
    out = paper_dir(paper_id)
    parsed = json.loads((out / "parsed.json").read_text(encoding="utf-8"))
    blocks = parsed["blocks"]
    sections, chunks = [], []
    section = {"id": "s0", "title": "Title and authors", "level": 1}
    sections.append(section)
    captions, attached = {}, set()  # caption blocks attach to the table or figure next to them

    for i, b in enumerate(blocks):
        if b["type"] == "caption" and re.match(r"(Figure|Fig\.|Table)\s*\d", b["text"]):
            near = [x for x in blocks[max(0, i - 2):i + 3] if x["type"] in ("table", "figure", "chart")]
            if near:
                captions[near[0]["id"]] = b["text"]
                attached.add(b["id"])

    def add(kind, text, src, **extra):
        chunks.append({"id": f"c{len(chunks) + 1:03d}", "section_id": section["id"],
                       "section": section["title"], "kind": kind, "text": text,
                       "pages": sorted({x["page"] for x in src}), "blocks": [x["id"] for x in src], **extra})

    for i, b in enumerate(blocks):
        t = b["type"]
        if b["id"] in attached:
            continue
        if section["title"] == "References" and t != "reference":
            # Anything after the reference list is an appendix. A short line opens it as its title.
            short = t in ("caption", "paragraph", "heading") and len(b["text"]) < 60
            section = {"id": f"s{len(sections)}", "title": b["text"] if short else "Appendix",
                       "level": 1, "page": b["page"], "appendix": True}
            sections.append(section)
            if short:
                continue
        if t == "title":
            add("title", b["text"], [b])
        elif t == "authors":
            add("authors", b["text"], [b])
        elif t == "heading":
            if b["text"].lower() == "references":
                section = {"id": f"s{len(sections)}", "title": "References", "level": 1}
                sections.append(section)
                continue
            section = {"id": f"s{len(sections)}", "title": b["text"], "level": b.get("level", 1),
                       "page": b["page"]}
            sections.append(section)
        elif t == "reference":
            continue  # never read aloud; counted below
        elif t == "paragraph":
            prev = chunks[-1] if chunks else None
            if (prev and prev["kind"] == "paragraph" and prev["section_id"] == section["id"]
                    and len(prev["text"]) < MIN_MERGE and len(prev["text"]) + len(b["text"]) < MAX_SOURCE):
                prev["text"] += "\n" + b["text"]
                prev["blocks"].append(b["id"])
                prev["pages"] = sorted(set(prev["pages"]) | {b["page"]})
                continue
            for piece in split_long(b["text"]):
                add("paragraph", piece, [b])
        elif t == "equation":
            context = next((c["text"] for c in reversed(chunks) if c["kind"] == "paragraph"), "")
            add("equation", b["latex"], [b], latex=b["latex"], number=b.get("number"),
                context=context[-500:])
        elif t == "table":
            add("table", captions.get(b["id"], ""), [b], html=b["html"], caption=captions.get(b["id"], ""))
        elif t == "figure":
            add("figure", captions.get(b["id"], ""), [b], caption=captions.get(b["id"], ""),
                description=b["description"], described_by="Sarvam Vision")
        elif t == "chart":
            add("chart", captions.get(b["id"], ""), [b], caption=captions.get(b["id"], ""),
                data=b["data"], described_by="Sarvam Vision")
        elif t == "caption":
            add("caption", b["text"], [b])
        elif t == "footnote":
            add("footnote", b["text"], [b])

    # The authors are one chunk, not seven.
    authors = [c for c in chunks if c["kind"] == "authors"]
    if len(authors) > 1:
        first = authors[0]
        first["text"] = "\n".join(c["text"] for c in authors)
        first["blocks"] = [x for c in authors for x in c["blocks"]]
        chunks = [c for c in chunks if c["kind"] != "authors" or c is first]
        for n, c in enumerate(chunks, 1):
            c["id"] = f"c{n:03d}"

    result = {"paper_id": paper_id, "title": parsed["title"], "sections": sections, "chunks": chunks,
              "references_skipped": sum(b["type"] == "reference" for b in blocks)}
    (out / "chunks.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    kinds = {}
    for c in chunks:
        kinds[c["kind"]] = kinds.get(c["kind"], 0) + 1
    longest = max(len(c["text"]) for c in chunks)
    print(f"{len(chunks)} chunks in {len(sections)} sections: {kinds}. Longest source text {longest} chars. "
          f"References skipped: {result['references_skipped']}.")
    return result


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("paper_id")
    chunk(ap.parse_args().paper_id)
