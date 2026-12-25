"""Stage 1, parse: PDF to an ordered list of typed blocks, using Sarvam Document AI.

    python -m app.pipeline.parse data/attention/source.pdf --id attention

Writes data/<paper_id>/parsed.json and parse_report.md.
"""

import argparse
import io
import json
import re
import shutil
from pathlib import Path

import pypdf

from app.config import paper_dir
from app.sarvam import digitise

MAX_PAGES = 10  # Document AI limit per job

TYPE = {
    "headline": "title", "section-title": "heading", "paragraph": "paragraph", "formula": "equation",
    "table": "table", "image": "figure", "image-caption": "caption", "footnote": "footnote",
    "reference": "reference", "chart": "chart",
}
DROP = {"page-number", "header", "footer", "sidebar"}

LIGATURES = {"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st"}
# A word split by a line-end hyphen: "trans- former" or "trans-\nformer". Real compounds
# ("self-attention", "state-of-the-art") have no space after the hyphen, so they are kept.
SPLIT_WORD = re.compile(r"([a-z]{2,})-\s+([a-z]{2,})")


def clean(text):
    for k, v in LIGATURES.items():
        text = text.replace(k, v)
    text = SPLIT_WORD.sub(r"\1\2", text)
    text = text.replace("­", "")  # soft hyphen
    return re.sub(r"[ \t]+", " ", text).strip()


def split_pdf(pdf_path):
    reader = pypdf.PdfReader(pdf_path)
    n = len(reader.pages)
    for start in range(0, n, MAX_PAGES):
        w = pypdf.PdfWriter()
        for p in reader.pages[start:start + MAX_PAGES]:
            w.add_page(p)
        buf = io.BytesIO()
        w.write(buf)
        yield start, buf.getvalue()


def heading_level(text):
    m = re.match(r"^(\d+(?:\.\d+)*)\s", text)
    return m.group(1).count(".") + 1 if m else 1


CAPTION = re.compile(r"\b((?:Figure|Table)\s+(\d+)):")


def recover_captions(pdf_path, blocks):
    """Document AI sometimes misses a caption. Take any missing "Figure N:" or "Table N:" caption
    from the PDF's own text layer, and mark where it came from."""
    have = {m.group(1) for b in blocks if b["type"] == "caption" for m in [CAPTION.match(b["text"])] if m}
    reader = pypdf.PdfReader(pdf_path)
    for page_no, page in enumerate(reader.pages, 1):
        text = page.extract_text() or ""
        for m in CAPTION.finditer(text):
            if m.group(1) in have:
                continue
            raw = text[m.start():m.start() + 600].split("\n\n")[0]
            raw = clean(" ".join(raw.split()))
            end = raw.rfind(". ")
            caption = raw[:end + 1] if raw.endswith(".") is False and end > 0 else raw
            pos = max((i for i, b in enumerate(blocks) if b["page"] == page_no), default=len(blocks) - 1) + 1
            blocks.insert(pos, {"id": f"p{page_no}-textlayer", "page": page_no, "type": "caption",
                                "tag": "image-caption", "text": caption, "source": "pdf_text_layer"})
            have.add(m.group(1))
            print(f"  recovered missing caption from the PDF text layer: {caption[:70]}")


def parse(pdf_path, paper_id):
    out = paper_dir(paper_id)
    if Path(pdf_path).resolve() != (out / "source.pdf").resolve():
        shutil.copy(pdf_path, out / "source.pdf")
    blocks, dropped = [], []
    for offset, part in split_pdf(pdf_path):
        files = digitise(part, output_format="md")
        for name in sorted(n for n in files if "/metadata/page_" in n):
            page = json.loads(files[name])
            page_no = page["page_num"] + offset
            for b in sorted(page["blocks"], key=lambda b: b["reading_order"]):
                tag, text = b["layout_tag"], b["text"]
                if tag in DROP:
                    dropped.append({"page": page_no, "tag": tag, "text": text[:200]})
                    continue
                kind = TYPE.get(tag, "paragraph")
                blk = {"id": f"p{page_no}-{b['reading_order']}", "page": page_no, "type": kind,
                       "tag": tag, "confidence": b.get("confidence")}
                if kind == "equation":
                    latex = text.strip()
                    if re.fullmatch(r"\$?\(\d+\)\$?", latex):  # the equation number, e.g. $(1)$
                        prev = next((x for x in reversed(blocks) if x["type"] == "equation"), None)
                        if prev is not None and prev["page"] == page_no:
                            prev["number"] = latex.strip("$()")
                        continue
                    blk["latex"] = latex
                    blk["text"] = latex
                elif kind == "table":
                    blk["html"] = text
                    blk["text"] = re.sub(r"<[^>]+>", " ", text)
                elif kind == "chart":
                    # Data Sarvam read from a chart image, often as a Markdown table.
                    blk["data"] = text
                    blk["text"] = text
                elif kind == "figure":
                    # Sarvam Vision writes a description of the image. It is a description,
                    # not the paper's own text, and must be spoken as one.
                    blk["description"] = clean(text)
                    blk["text"] = blk["description"]
                else:
                    blk["text"] = clean(text)
                    if kind == "heading":
                        blk["level"] = heading_level(blk["text"])
                blocks.append(blk)

    recover_captions(pdf_path, blocks)

    # Page 1 paragraphs before the first heading are the author list.
    first_heading = next((i for i, b in enumerate(blocks) if b["type"] == "heading"), 0)
    for b in blocks[:first_heading]:
        if b["type"] == "paragraph":
            b["type"] = "authors"

    title = next((b["text"] for b in blocks if b["type"] == "title"), paper_id)
    parsed = {"paper_id": paper_id, "title": title, "pages": len(pypdf.PdfReader(pdf_path).pages),
              "blocks": blocks, "dropped": dropped}
    (out / "parsed.json").write_text(json.dumps(parsed, ensure_ascii=False, indent=1), encoding="utf-8")
    report(parsed, out)
    return parsed


def report(parsed, out):
    """The done-check for parse: equations and tables kept, no split words, no ligatures."""
    blocks = parsed["blocks"]
    counts = {}
    for b in blocks:
        counts[b["type"]] = counts.get(b["type"], 0) + 1
    prose = [b for b in blocks if b["type"] in ("paragraph", "heading", "caption", "footnote")]
    ligs = [(b["id"], c) for b in prose for c in b["text"] if c in LIGATURES]
    splits = [(b["id"], m.group(0)) for b in prose for m in re.finditer(r"\b[a-z]{2,}- [a-z]{2,}\b", b["text"])]
    lines = [f"# Parse report: {parsed['title']}", "",
             f"Pages: {parsed['pages']}. Blocks kept: {len(blocks)}. Dropped (page furniture): {len(parsed['dropped'])}.", "",
             "| Type | Count |", "|---|---|"] + [f"| {k} | {v} |" for k, v in sorted(counts.items())] + [
             "", f"Ligature characters left: {len(ligs)} {ligs[:10] if ligs else ''}",
             f"Split words left: {len(splits)} {splits[:10] if splits else ''}", "", "## Equations", ""]
    lines += [f"- {b['id']} ({'(' + b['number'] + ')' if b.get('number') else 'no number'}): `{b['latex']}`"
              for b in blocks if b["type"] == "equation"]
    lines += ["", "## Tables", ""]
    lines += [f"- {b['id']}: {len(re.findall('<tr', b['html']))} rows" for b in blocks if b["type"] == "table"]
    (out / "parse_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[:14]))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("--id", required=True)
    a = ap.parse_args()
    parse(a.pdf, a.id)
