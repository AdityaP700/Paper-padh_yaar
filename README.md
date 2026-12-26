# Paper Padh, Yaar

A voice that explains a research paper like a friend, then checks what stayed in your head.
Built for the Sarvam Year-End Hackathon.

## What it does

- Explains each idea with an everyday example, and its mood changes with the difficulty.
- Asks a question after the big ideas. A wrong answer comes back at the end.
- Plays a results table as notes: a higher note is a higher score.
- Works with the keyboard alone. Calm mode removes shouting and sound effects.

There are two versions of "Attention Is All You Need": a 5 minute story and the full 45 minute paper.

## Run the player

    python -m http.server 8000 --directory web

Open http://localhost:8000. The player is static. It needs no key.

## Make the audio

Python 3.11 or newer.

    pip install -r requirements.txt
    copy .env.example .env        # then add your Sarvam key

    python -m app.pipeline.parse attention
    python -m app.pipeline.chunk attention
    python -m app.pipeline.script attention
    python -m app.pipeline.mood attention
    python -m app.pipeline.speak attention
    python -m app.pipeline.export attention    # full paper to web/full
    python -m app.pipeline.cut attention       # story from cuts/attention.json to web/story

## Sarvam products used

- Document AI reads the PDF.
- Sarvam 105B writes the full paper's scripts and rates the difficulty.
- Sarvam's latest TTS model speaks.

## Known limits

- The story version's scripts and questions are written by hand, not generated.
- The full version still sounds like reading aloud in places.
- Only one paper has been run from start to end.
- It has not been tested with a screen reader or by a blind user yet.
