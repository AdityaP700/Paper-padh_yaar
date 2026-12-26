# Paper Padh, Yaar

![Paper Padh, Yaar — interactive demo preview](docs/demo.gif)

[Watch full demo with sound (MP4)](docs/demo.mp4) · [Static screenshot](docs/preview.png)

A voice that explains a research paper like a friend, then checks what stayed in your head.
Built for the Sarvam Year-End Hackathon.

## What it does

- Explains each idea with an everyday example, and its mood changes with the difficulty.
- Asks a question after the big ideas. A wrong answer comes back at the end.
- Plays a results table as notes: a higher note is a higher score.
- Press A to ask a doubt, or M to say it. It answers from the paper, then asks you one question back.
- Works with the keyboard alone. Calm mode removes shouting and sound effects.

There are two versions of "Attention Is All You Need": a 5 minute story and the full 45 minute paper.

## Run it

    python server.py

Open http://localhost:8000. With a key in `.env`, "Ask a doubt" appears. The key stays on the server.
To run only the player, with no key: `python -m http.server 8000 --directory web`.

## Put it online

Any host that runs Python works. Build with `pip install -r requirements.txt`, start with `python server.py`,
and set `SARVAM_API_KEY`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER` and `SARVAM_TTS_LANGUAGE` in the host's settings.
`ASK_PER_DAY` (default 150) caps paid actions for everyone, and `ASK_PER_HOUR` (default 15) per visitor.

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
- Saaras hears a spoken doubt, and Sarvam 105B answers it.

## Known limits

- The story version's scripts and questions are written by hand, not generated.
- The full version still sounds like reading aloud in places.
- Doubts are answered from the spoken explanations, not the original text, and an AI can be wrong.
- Question counts reset when the server restarts.
- Only one paper has been run from start to end.
- It has not been tested with a screen reader or by a blind user yet.
