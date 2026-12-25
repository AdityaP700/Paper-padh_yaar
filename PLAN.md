# Plan

Steps follow `ANTIGRAVITY_PROMPT.md`. Each one runs on a real sample before the next starts.

1. **Voice test**: say one line per mood from `moods.json` and save each as audio. A human listens and marks which moods sound different.
2. **parse and chunk**: work on "Attention Is All You Need". Equations and tables are kept, and no word comes out broken or joined.
3. **script and mood**: rewrite each chunk as speech. No symbols, no citations, under 2,500 characters.
4. **speak and player**: cached TTS, then the one-page player. The first section must play with the keyboard alone.
5. **Maths voices and hear the graph**: a pitch-split fraction and a results table played as tones.
6. **check**: run speech-to-text on the audio and log every mistake to `data/<paper_id>/failures.md`.

## File layout

```
app/
  config.py        env loading (.env), model choices
  sarvam.py        Sarvam API calls (TTS, STT, Document AI, LLM), with caching
  hinglish.py      checks docs/hinglish-style.md
  speakable.py     checks a script is ready to speak (symbols, citations, length, numbers)
  pipeline/
    parse.py  chunk.py  script.py  mood.py  speak.py  check.py
                   run as: python -m app.pipeline.<stage> <paper_id>
  server.py        FastAPI: upload, status, audio, chunk JSON
web/
  index.html  style.css  player.js  sonify.js  keys.js
scripts/
  voice_test.py    step 1
moods.json
data/<paper_id>/   parsed.json, chunks.json, script.json, mood.json, script_review.md, audio/, failures.md   (git-ignored)
data/_cache/       tts/, docai/, chat/: every paid call cached by hash of its input   (git-ignored)
```
