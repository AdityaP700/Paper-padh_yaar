"""Stage: extract 6-8 main claims from a paper and rate their evidence certainty with Sarvam Prism.

    python -m app.pipeline.claims attention

Reads data/<paper_id>/chunks.json.
Writes data/<paper_id>/claims.json and data/<paper_id>/claims_review.md.

Rules:
1. Sarvam 105B picks 6-8 main claims with an exact verbatim quote, chunk_id, section, plain summary,
   and supporting_chunk_ids.
2. Code rejects any claim whose quote is not in that chunk word-for-word (ignoring whitespace only).
   Retries once, then drops any still-invalid quote.
3. Sarvam Prism (POST /v2/systemone, model sarvam-prism) evaluates each quote + supporting chunks
   with one `choice` question over (`pakka`, `lagta_hai`, `proof_kahan`). All probabilities are saved.
4. Hedge words in the quote (suspect, may, might, hypothesize, suggest, seems, appears, believe)
   prevent the level from ever being `pakka`.
5. If the hedge rule and Prism disagree, or Prism's top probability < 0.7, choose the less certain
   level and set `needs_review: true`.
"""

import argparse
import json
import re

from app.config import paper_dir
from app.pipeline.script import html_table_to_rows
from app.sarvam import chat, prism

LEVEL_RANK = {"proof_kahan": 0, "lagta_hai": 1, "pakka": 2}
HEDGE_RE = re.compile(
    r"\b(suspect|suspects|suspected|may|might|hypothesize|hypothesizes|hypothesized|"
    r"suggest|suggests|suggested|seems|seem|seemed|appears|appear|appeared|"
    r"believe|believes|believed)\b",
    re.I,
)

EXTRACT_SYSTEM = """You are reading a research paper to pick 6 to 8 of its most important claims for college students.
Include a mix of:
- Measured empirical results (for example benchmark scores or training times).
- Hedged hypotheses or explanations (where the authors say they suspect, hypothesize, suggest, or believe something).
- Architectural or theoretical claims (including any claim stated without direct proof or citation if present).

CRITICAL RULES:
1. Every `quote` MUST be copied WORD-FOR-WORD from the exact chunk you cite in `chunk_id`. Do not paraphrase, shorten with "...", or fix spelling inside `quote`.
2. `supporting_chunk_ids` must list any chunk IDs (including tables, equations, or results paragraphs) that give evidence for or against the claim. Use [] if none.
3. `plain` must be one clear, simple sentence stating the claim in plain English.
4. Reply with ONLY one JSON object:
{"claims": [{"quote": "...", "chunk_id": "c003", "section": "...", "plain": "...", "supporting_chunk_ids": ["c055"], "reason": "..."}]}"""

PRISM_QUESTIONS = {
    "certainty": {
        "type": "choice",
        "instructions": (
            "Rate how strongly the provided paper excerpts support the quoted claim. "
            "If the quote cites another paper for the claim, do NOT choose proof_kahan. "
            "proof_kahan means 'not supported in this paper', never 'false'."
        ),
        "criteria": {
            "pakka": "The paper directly measured, proved, or empirically demonstrated this claim with results in the provided excerpts.",
            "lagta_hai": "The authors hedge or speculate (suspect, may, might, hypothesize, suggest, believe), or only offer a partial/small test.",
            "proof_kahan": "Stated as fact, but the paper provides no measurement, derivation, reasoning, or citation to support it.",
        },
    }
}


def norm_ws(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "")).strip()


def chunk_raw_text(chunk: dict) -> str:
    """Text against which verbatim quotes are checked."""
    parts = []
    for k in ("text", "caption", "context", "latex", "description", "data"):
        if chunk.get(k):
            parts.append(str(chunk[k]))
    if chunk.get("html"):
        parts.append(html_table_to_rows(chunk["html"]))
        parts.append(re.sub(r"<[^>]+>", " ", chunk["html"]))
    return norm_ws(" ".join(parts))


def quote_in_chunk(quote: str, chunk: dict | None) -> bool:
    if not quote or not chunk:
        return False
    q = norm_ws(quote)
    if len(q) < 12:
        return False
    return q in chunk_raw_text(chunk)


def format_chunks_for_llm(chunks: list[dict], max_chars: int = 22000) -> str:
    lines = []
    total = 0
    for c in chunks:
        if c["kind"] in ("title", "authors", "footnote"):
            continue
        body = c.get("text") or ""
        if c["kind"] == "table" and c.get("html"):
            body = f"{c.get('caption', '')}\n{html_table_to_rows(c['html'])}"
        elif c["kind"] == "equation" and c.get("latex"):
            body = f"{c.get('context', '')} {c['latex']}"
        elif c["kind"] == "figure":
            body = c.get("caption") or c.get("description") or ""
        body = norm_ws(body)
        if not body:
            continue
        line = f"[{c['id']} | {c['section']} | {c['kind']}] {body[:700]}"
        if total + len(line) + 1 > max_chars and len(lines) >= 12:
            break
        lines.append(line)
        total += len(line) + 1
    return "\n".join(lines)


def _fallback_verbatim_claims(chunks: list[dict], limit: int = 6) -> list[dict]:
    """Deterministic verbatim claim fallback if LLM extraction fails on an unusual PDF."""
    out = []
    for c in chunks:
        if c.get("kind") in ("title", "authors", "footnote"):
            continue
        raw = chunk_raw_text(c)
        if len(raw) < 40:
            continue
        sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", raw) if len(s.strip()) >= 30]
        quote = sents[0][:240] if sents else raw[:240]
        if quote_in_chunk(quote, c):
            out.append({
                "quote": quote,
                "chunk_id": c["id"],
                "section": c.get("section") or "Main section",
                "plain": quote,
                "supporting_chunk_ids": [],
                "reason": "Extracted verbatim from section text.",
            })
        if len(out) >= limit:
            break
    return out


def parse_json_reply(text: str) -> dict:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("No JSON object in chat reply")
    return json.loads(m.group(0))


def extract_claims(paper_title: str, chunks: list[dict]) -> list[dict]:
    by_id = {c["id"]: c for c in chunks}
    corpus = format_chunks_for_llm(chunks)
    messages = [
        {"role": "system", "content": EXTRACT_SYSTEM},
        {
            "role": "user",
            "content": f"Paper: {paper_title}\n\nChunks:\n{corpus}\n\nPick 6 to 8 main claims. Return JSON only.",
        },
    ]

    raw_claims = []
    for attempt, effort in enumerate(("medium", "low")):
        try:
            reply = chat(messages, max_tokens=8000, reasoning_effort=effort, cache_tag=f"claims_v2_{attempt}")
            raw_claims = parse_json_reply(reply).get("claims", [])
            if raw_claims:
                break
        except Exception as e:
            print(f"  Claim extraction attempt {attempt + 1} failed ({type(e).__name__})", flush=True)
            raw_claims = []

    valid, rejected = [], []
    for item in raw_claims:
        cid = item.get("chunk_id")
        q = item.get("quote", "")
        if quote_in_chunk(q, by_id.get(cid)):
            valid.append(item)
        else:
            rejected.append(item)

    # Retry once for any rejected quotes, supplying the exact chunk text
    if rejected:
        fix_lines = []
        for r in rejected:
            cid = r.get("chunk_id")
            src = chunk_raw_text(by_id[cid]) if cid in by_id else "(unknown chunk_id)"
            fix_lines.append(
                f"- Rejected quote for {cid}: {r.get('quote')!r}\n  Exact text of {cid}: {src[:700]}"
            )
        retry_messages = messages + [
            {"role": "assistant", "content": json.dumps({"claims": raw_claims}, ensure_ascii=False)},
            {
                "role": "user",
                "content": (
                    "These quotes did not appear word-for-word in their cited chunk. "
                    "Fix ONLY these rejected claims using an exact verbatim substring from the chunk text, "
                    "and return {\"claims\": [...]} with ONLY the fixed claims:\n"
                    + "\n".join(fix_lines)
                ),
            },
        ]
        try:
            retry_reply = chat(retry_messages, max_tokens=8000, reasoning_effort="low", cache_tag="claims_v2_retry")
            fixed_claims = parse_json_reply(retry_reply).get("claims", [])
            for item in fixed_claims:
                cid = item.get("chunk_id")
                if quote_in_chunk(item.get("quote", ""), by_id.get(cid)):
                    valid.append(item)
        except Exception as e:
            print(f"  Quote retry failed ({type(e).__name__}); dropping {len(rejected)} rejected claim(s).")

    # Deduplicate by (chunk_id, normalized quote)
    seen, out = set(), []
    for item in valid:
        key = (item["chunk_id"], norm_ws(item["quote"]))
        if key in seen:
            continue
        seen.add(key)
        out.append(item)
    if len(out) < 2:
        out = _fallback_verbatim_claims(chunks, limit=6)
    return out[:8]


def rate_claim(claim: dict, by_id: dict) -> dict:
    cid = claim["chunk_id"]
    supp_ids = [s for s in (claim.get("supporting_chunk_ids") or []) if s in by_id and s != cid]

    state_parts = [
        f"Claim quote ({cid}, section {claim.get('section') or by_id[cid]['section']}): \"{claim['quote']}\"",
        f"Plain summary: {claim.get('plain', '')}",
        f"Source chunk [{cid}]: {chunk_raw_text(by_id[cid])}",
    ]
    for sid in supp_ids[:4]:
        state_parts.append(f"Supporting chunk [{sid}, {by_id[sid]['section']}]: {chunk_raw_text(by_id[sid])[:1200]}")

    resp = prism("\n\n".join(state_parts), PRISM_QUESTIONS, cache_tag="claims_v1")
    ans = resp.get("answers", {}).get("certainty", {})
    prism_choice = ans.get("choice") or "lagta_hai"
    probs = ans.get("probabilities") or {}
    top_prob = float(probs.get(prism_choice, max(probs.values(), default=0.0)))

    hedges = sorted({m.group(0).lower() for m in HEDGE_RE.finditer(claim["quote"])})
    rule_max = "lagta_hai" if hedges else "pakka"

    final_level = prism_choice
    needs_review = False
    reasons = []

    if LEVEL_RANK.get(prism_choice, 1) > LEVEL_RANK[rule_max]:
        final_level = rule_max
        needs_review = True
        reasons.append(f"hedge word(s) in quote ({', '.join(hedges)}) capped Prism's '{prism_choice}' to '{rule_max}'")

    if top_prob < 0.7:
        needs_review = True
        # Pick the less certain level when Prism is unsure (< 0.7)
        if final_level == "pakka":
            final_level = "lagta_hai"
        reasons.append(f"Prism top probability {top_prob:.2f} < 0.70")

    return {
        "quote": norm_ws(claim["quote"]),
        "chunk_id": cid,
        "section": claim.get("section") or by_id[cid]["section"],
        "plain": claim.get("plain", "").strip(),
        "supporting_chunk_ids": supp_ids,
        "extract_reason": claim.get("reason", "").strip(),
        "hedge_words": hedges,
        "prism_choice": prism_choice,
        "prism_probabilities": {k: round(float(v), 4) for k, v in probs.items()},
        "prism_top_prob": round(top_prob, 4),
        "level": final_level,
        "needs_review": needs_review,
        "review_notes": reasons,
    }


def write_review(out, title: str, rated: list[dict]):
    lines = [
        f"# Claims review: {title}",
        "",
        "Note: Prism probabilities measure how sure Prism is of its label, NOT the probability that the claim is true.",
        "Approve or edit every level before generating any audio.",
        "",
    ]
    for i, c in enumerate(rated, 1):
        flag = " **[NEEDS REVIEW]**" if c["needs_review"] else ""
        probs_str = ", ".join(f"{k}: {v:.2f}" for k, v in c["prism_probabilities"].items())
        lines += [
            f"## {i}. `{c['level']}`{flag} — {c['chunk_id']} ({c['section']})",
            "",
            f"> {c['quote']}",
            "",
            f"- **Plain:** {c['plain']}",
            f"- **Supporting chunks:** {', '.join(c['supporting_chunk_ids']) or 'none'}",
            f"- **Why picked:** {c['extract_reason']}",
            f"- **Hedge words in quote:** {', '.join(c['hedge_words']) or 'none'}",
            f"- **Prism choice:** `{c['prism_choice']}` ({probs_str})",
        ]
        if c["review_notes"]:
            lines.append(f"- **Review note:** {'; '.join(c['review_notes'])}")
        lines.append("")
    (out / "claims_review.md").write_text("\n".join(lines), encoding="utf-8")


def run(paper_id: str):
    out = paper_dir(paper_id)
    data = json.loads((out / "chunks.json").read_text(encoding="utf-8"))
    chunks = data["chunks"]
    by_id = {c["id"]: c for c in chunks}

    print(f"Extracting claims for {paper_id} ({len(chunks)} chunks)...", flush=True)
    claims = extract_claims(data["title"], chunks)
    print(f"  {len(claims)} verbatim-verified claims extracted.", flush=True)

    rated = []
    for i, c in enumerate(claims, 1):
        try:
            r = rate_claim(c, by_id)
            r["id"] = f"cl{i:02d}"
            rated.append(r)
            flag = " [REVIEW]" if r["needs_review"] else ""
            print(
                f"  {r['id']} {r['chunk_id']} -> {r['level']:<11} "
                f"(prism={r['prism_choice']} {r['prism_top_prob']:.2f}){flag}",
                flush=True,
            )
        except Exception as e:
            print(f"  ERR rating claim {i} ({c.get('chunk_id')}): {type(e).__name__}", flush=True)
            raise

    payload = {
        "paper_id": paper_id,
        "title": data["title"],
        "note": "prism_probabilities reflect Prism's confidence in the label, not truth probability.",
        "claims": rated,
    }
    (out / "claims.json").write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    write_review(out, data["title"], rated)
    print(f"\nWrote {out / 'claims.json'} and {out / 'claims_review.md'}")
    return payload


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("paper_id")
    run(ap.parse_args().paper_id)
