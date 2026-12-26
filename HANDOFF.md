# Handoff to Claude Code

Antigravity builds the app and the simple stages. Give Claude Code these, which are the hard ones:

1. Equations: turn an equation (from the page image) into a tree of parts, then into spoken
   phrases with a pitch for each part. Test with 10 equations from Attention, Adam and DDPM.
2. Parse quality: compare the parsed text with the page image and fix lost divide signs,
   powers, Greek letters and split words.
3. The `check` stage: compare speech-to-text output with the script without false alarms
   (for example "10" and "ten").
4. Accessibility review: keyboard traps, focus order, ARIA, screen reader announcements.

## How to hand over
Write below: what you were doing, the file, the exact input, what you expected, what happened.

## Open items

- 2026-12-25, Claude Code / Antigravity, parse quality (task 2). Paper: Attention Is All You Need,
  page 6, Table 1. Document AI returned the convolutional row's maximum path length as `O(ₖ(n))`.
  The paper prints `O(log_k(n))`: the "log" was lost. Fixed for Attention in `data/attention/chunks.json`
  and regenerated `c036` (`order of log base k of n`). General PDF-text-layer table cell verification
  in `app/pipeline/parse.py` is still open for future papers.
- 2026-12-25, Claude Code, parse quality (task 2). Same paper, page 15. Document AI dropped the
  Figure 5 caption completely. Fixed: `parse.recover_captions` takes missing "Figure N:" and
  "Table N:" captions from the PDF text layer and marks them `source: pdf_text_layer`.
- 2026-12-25, Claude Code / Antigravity, script stage. Paper: Attention, chunk c055 (Table 2, the
  main results table). Fixed: `html_table_to_rows` in `app/pipeline/script.py` converts HTML tables
  (resolving rowspan/colspan and stripping citation brackets) to plain-text rows, and `app/speakable.py`
  no longer feeds a scrambled global first-occurrence number list into retries. `c055` and `c062`
  now pass with 0 flagged issues and all rows/numbers verified against the PDF.
