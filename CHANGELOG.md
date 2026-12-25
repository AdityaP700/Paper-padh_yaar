# Change log

Newest first. One line per change: date, who (Antigravity, Claude Code or person), what, why.

## 2026-12-25
- Claude Code: step 3. `script` (sarvam-105b, one call per chunk, prompt v5) and `mood` on Attention: 74 chunks spoken, 2 skipped, 0 failing checks, longest 1,043 characters. Pain meter names warmup schedule, scaling by root d k, and representation subspaces. Readable output in `data/attention/script_review.md`.
- Claude Code: `app/speakable.py` checks every script: no symbols, citations or links, under 2,500 characters, Hinglish rules, and no number that is not in the chunk's own source. Failing scripts get one retry with the problems listed. The number check caught a leaked prompt tag and two places where the model reused numbers from the previous chunk; the previous chunk is no longer sent.
- Claude Code: parse recovers captions Document AI missed from the PDF text layer (Figure 5), and keeps `chart` blocks for "hear the graph".
- Claude Code: step 2. `parse` (Sarvam Document AI, PDF split into 10-page jobs, cached by PDF hash) and `chunk` on Attention Is All You Need: 76 chunks, 7 equations, 4 tables, 3 figures, 2 charts, 0 split words, 0 ligatures. References skipped, appendix kept as its own section.
- Claude Code: voice test run on 4 voices (ishita and shubh code-mixed companions, aparna English companion, Sarvam's latest TTS model with tags) plus a hi-IN run of the 5 Devanagari lines. Comparison page at `data/voice_test/index.html`.
- Claude Code: `tagged` line per mood (emotion and sound tags for the expressive model). Calm mode can play `sample`, which is the same line without tags.
- Claude Code: Hinglish writing rules (`docs/hinglish-style.md`) and checker (`app/hinglish.py`). Mood samples rewritten in mixed script (Hindi in Devanagari, English in Latin) and ALL CAPS removed, because Sarvam documents romanised Hindi as degrading TTS quality.
- Claude Code: API keys moved from `.env.example` (tracked) to `.env` (ignored).
- Claude Code: step 1 voice test script (`scripts/voice_test.py`), one cached TTS clip per mood plus a listening page and sheet. Loudness capped at 1.5 for listener safety.
- Claude Code: repo set up, `PLAN.md` with plan and file layout, `.gitignore`, `.env.example`.
- Claude: project rules, first prompt, handoff notes and 18 moods written. No app code yet.
