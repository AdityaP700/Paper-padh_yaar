# Change log

Newest first. One line per change: date, who (Antigravity, Claude Code or person), what, why.

## 2026-12-25
- Claude Code: voice test run on 4 voices (ishita and shubh code-mixed companions, aparna English companion, Sarvam's latest TTS model with tags) plus a hi-IN run of the 5 Devanagari lines. Comparison page at `data/voice_test/index.html`.
- Claude Code: `tagged` line per mood (emotion and sound tags for the expressive model). Calm mode can play `sample`, which is the same line without tags.
- Claude Code: Hinglish writing rules (`docs/hinglish-style.md`) and checker (`app/hinglish.py`). Mood samples rewritten in mixed script (Hindi in Devanagari, English in Latin) and ALL CAPS removed, because Sarvam documents romanised Hindi as degrading TTS quality.
- Claude Code: API keys moved from `.env.example` (tracked) to `.env` (ignored).
- Claude Code: step 1 voice test script (`scripts/voice_test.py`), one cached TTS clip per mood plus a listening page and sheet. Loudness capped at 1.5 for listener safety.
- Claude Code: repo set up, `PLAN.md` with plan and file layout, `.gitignore`, `.env.example`.
- Claude: project rules, first prompt, handoff notes and 18 moods written. No app code yet.
