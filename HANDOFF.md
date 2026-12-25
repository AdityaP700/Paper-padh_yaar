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

- 2026-12-25, Claude Code, parse quality (task 2). Paper: Attention Is All You Need, page 6, Table 1.
  Document AI returned the convolutional row's maximum path length as `O(ₖ(n))`. The paper prints
  O(log_k(n)): the "log" was lost. Expected: a check that compares table cells with the PDF text layer.
  Not fixed yet; the script for that table skips the row, so nothing wrong is spoken.
- 2026-12-25, Claude Code, parse quality (task 2). Same paper, page 15. Document AI dropped the
  Figure 5 caption completely. Fixed: `parse.recover_captions` takes missing "Figure N:" and
  "Table N:" captions from the PDF text layer and marks them `source: pdf_text_layer`.
- 2026-12-25, Claude Code, script stage. Paper: Attention, chunk c055 (Table 2, the main results
  table). Input: the table HTML plus caption, prompt v6. Expected: a short script. What happened:
  sarvam-105b spends its whole token budget reasoning and returns no content (finish_reason
  length) on all three attempts, at reasoning medium, low, and low with 16,000 tokens. Sending
  reasoning_effort null did not stop it reasoning (5,660 reasoning tokens in one test). The chunk
  is flagged and not spoken. Next idea: send the table as plain text rows instead of HTML.
