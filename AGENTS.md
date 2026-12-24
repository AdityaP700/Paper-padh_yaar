# Paper Padh, Yaar: project rules

## What this is
A web app where a blind or low-vision student drops a research paper (PDF) and hears it
explained in simple Hinglish or English, like a friend reading it with them. It must also work
for someone who cannot speak: every action is a key press or a button. No voice input needed.

Built for the Sarvam Year-End Hackathon. It closes 12 AM IST, 30 December 2026
(29 December is the last full day). Submission needs a public repo and at least one Sarvam product.

## Stack
- Backend: Python 3.11+, FastAPI.
- Frontend: plain HTML, CSS and JavaScript. No framework. Semantic HTML.
- Storage: files on disk under `data/<paper_id>/`. No database.

## Pipeline (one module per stage, each saves its output as JSON)
1. `parse`: PDF to pages, headings, equations, tables, figures (Sarvam Document AI first).
2. `chunk`: one idea per chunk. Spoken script for a chunk stays under 2,500 characters.
3. `script`: LLM rewrites a chunk as speech. Equations become words. No symbols or citations.
4. `mood`: pick a mood and a difficulty level (1 to 5) from `moods.json`.
5. `speak`: Sarvam TTS. Cache audio by hash of (text, voice, settings, model).
6. `check`: Sarvam speech-to-text on each sentence; flag numbers and terms that differ.
7. `play`: the web player.

## Models
- Chosen by environment variables: `LLM_PROVIDER` (`sarvam`, `gemini` or `grok`), `LLM_MODEL`,
  `VISION_PROVIDER`, `SARVAM_TTS_MODEL` (default `bulbul:v4-flash`).
- Default script writer: Sarvam 105B. Use Gemini only for describing figures and reading
  equations from page images, if Sarvam cannot do it well. Grok is an optional swap.
- Read the current API docs before writing any API call. Do not guess parameter names.
- Sarvam TTS limits (check again): 2,500 characters per REST request, pace 0.5 to 2.0,
  pitch -0.5 to 0.5, loudness 0.1 to 2.5, temperature 0.01 to 1.0,
  `enable_preprocessing` is off by default, so turn it on.

## Hard rules
- Keys live only in `.env`. `.env` is in `.gitignore`. Never print or commit a key.
- Never write the name of any private beta model, or any private docs link, in code, comments,
  commits, README or logs. In public text call it "Sarvam's latest TTS model".
  The beta model id, if used, goes only in `.env`.
- Credits are limited. Never call a paid API twice for the same input. Tests use saved samples.
- Every spoken line follows `docs/hinglish-style.md` (Hindi in Devanagari, English in Latin
  letters) and passes `app/hinglish.py` before it goes to TTS.
- Never invent content that is not in the paper. Examples are allowed, and are spoken as
  "here is my example". If a chunk is unclear, say so.
- Accessibility is a feature, not polish: full keyboard use, visible focus, correct ARIA labels,
  works with NVDA and VoiceOver, never auto-play, a calm mode that removes shouting and
  sound effects, and a hard cap on loudness.

## Working style
- Plan first, then build one stage at a time. Run it on a real sample before the next stage.
- After every change, add a line to `CHANGELOG.md`.
- Commit at least once every day with a clear message.
- If stuck after two tries, write the problem into `HANDOFF.md` and stop.
