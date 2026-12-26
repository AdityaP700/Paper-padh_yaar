# Change log

Newest first. One line per change: date, who (Antigravity, Claude Code or person), what, why.

## 2026-12-26
- Antigravity: Step 1 certainty voice test (`scripts/certainty_test.py`): generated 12 clips (2 Attention claims x 3 levels x 2 versions A/B, 1,066 chars, 0 warnings) and blind keyboard test page in `data/certainty_test/index.html` with separate A/B confusion matrices and copyable results.
- Claude: "ask a doubt" (`server.py`, `app/doubt.py`, Saaras in `app/sarvam.py`, player keys A and M): answers from the paper, asks one question back, capped per visitor and per day. Tested with a fake Sarvam, not yet with the real one.
- Claude: web player (`web/index.html`): keyboard control, quizzes with a rematch, results as notes, calm mode, resume. Plays `web/story` first, `?p=full` for the full paper. Checked in Chromium, not yet with a screen reader.
- Claude: `export` stage copies the 75 Attention recordings to `web/full` as MP3 (21 MB). No API calls.
- Claude: `cut` stage and `cuts/attention.json`, a hand-written 5 minute story where the mood changes inside a piece. Audio not generated yet.
- Claude: script prompt v7 asks for an explanation, not a rewording, because 0 of 74 scripts asked a question and 54 used the same Hindi filler. Not yet run on any chunk.
- Claude: `scripts/check_private.py` looks for `.env` values in the files and the git history before the repo goes public.

## 2026-12-26
- Antigravity: applied 8 polish/behaviour fixes to `frontend/`: dedicated Home fan stage with viewport-height scaling (zero hero overlap at 1280x720/1440x900/390x844), calm 220ms hover + 60ms staggered mount entrance, full scrollable idea list with auto-scroll in Reader, 3-way back navigation (header arrow, browser history, `ArrowLeft`/`ArrowRight`) with saved playhead restore, persistent waveform bar + playhead + washed phrase across Line Tap close, empty-idea & audio-error guards, Library card status dots (`Ready` / `Aa raha hai` + toast), and header `Calm`/`Keys` pill toggles.
- Antigravity: rebuilt the 4-screen Next.js UI (`Home`, `Reader`, `Line Tap`, `Library`) to the cream-ground (`#fdf9ef`) pastel-card design with `1.5px solid #09090b` ink borders, `#f2c230` spoken underline, Hinglish line-tap popover / mobile bottom sheet, and 7 `roughjs`-baked SVG icons (`RoughIcons.tsx`, seed 11, no icon library) while preserving `audio.ts`, Sarvam MP3s, and `web/index.html` untouched.
- Antigravity: built Next.js App Router + Tailwind v4 paper-pile reader in `frontend/` (`output: "export"` to `frontend/out/`) with 1-to-1 parity to `web/index.html` (keyboard map, calm mode, letter keys, quizzes + rematch, hear-the-graph, speed pills, localStorage progress), real 200-bin `peaks.json` via `scripts/build_peaks.py` (`story` 25.7 KB, `full` 74.6 KB) + `decodeAudioData` fallback, and all four screens (`/`, `/paper`, `/read`, `/focus`).
- Antigravity: generated all 8 story pieces (26 MP3 clips, 56 requests, 6,629 chars, 8.8 min, 0 warnings) in `web/story/` using `aparna_en_companion` + Sarvam's latest expressive TTS model; whitelisted public `.env.example` default `gemini-3.1-flash-lite` in `scripts/check_private.py` (check clean).

## 2026-12-25
- Antigravity: stage 5 `speak` (`app/pipeline/speak.py`) using `aparna_en_companion` on Sarvam's latest expressive TTS model (500-char sentence splitting, emotion/sound tags, 1.5 loudness cap, `--calm` mode, full cache reuse). Produced all 75 Attention audio clips (74 chunks + pain meter, 45.1 min, 104 requests / 35,239 chars, 0 failures, 0 warnings) in `data/attention/audio/`. Expressive model pricing is not published.
- Antigravity: plain-text table formatter (`html_table_to_rows`) with citation stripping in `app/pipeline/script.py`, and fixed `numbers_out_of_order` retry hint in `app/speakable.py`. Resolved `c055` (Table 2, all 10 rows verified), `c062` (Table 3, removed mislabelled 128), and `c036` (Table 1, corrected to `O(log_k(n))`); verified `c068` (Table 4).
- Claude Code: number-order check in `app/speakable.py`: numbers must be said in the paper's order (a repeat is allowed), and the retry is told the paper's order. Prompt v6 also asks for every number with its row label. c062 and c068 rewritten; c055 (Table 2) now fails with a cut-off reply, logged in HANDOFF.md and not spoken.
- Claude Code: `scripts/compare_chunk.py` and `sarvam.tts()`: equation 1 (c022) in 3 voices on Flash and the expressive model, 6 samples in `data/voice_compare/attention_c022/`. Flash costs ₹1.11 per sample (557 characters); the expressive model's price is not on the public pricing page.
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
