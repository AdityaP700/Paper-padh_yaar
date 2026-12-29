# Paper Padh, Yaar

![Paper Padh, Yaar — interactive demo preview](docs/demo.gif)

[Watch full demo with sound (MP4)](docs/demo.mp4) · [Static screenshot](docs/preview.png)

**Research papers read like an audiobook by a friend — with a voice that knows when to doubt.**  
Built for the **Sarvam Year-End Hackathon**.

## The problem

Screen readers read academic PDFs verbatim — turning two-column layouts, LaTeX equations, tables, and `[12]` citations into a wall of noise. Worse, paper readers narrate a proven experimental result and an author's unverified guess in the exact same confident tone.

**Who it is for:** Blind, low-vision, non-speaking, and first-time college students in India who want to understand real research papers by listening — without needing voice input or staring at dense PDFs.

## What it does

- **10-paper Audiobook Library + live PDF / arXiv ingestion:** Start listening immediately to **Attention Is All You Need** (5-minute story + 45-minute full paper), **LoRA** (`2106.09685`), and **Chain-of-Thought** (`2201.11903`), or click any of the 7 suggested iconic papers (*ResNet, RAG, BERT, DDPM, DPO, FlashAttention, Scaling Laws*) — or drop your own PDF / paste an arXiv link — to parse, chunk, rate, and narrate it live.
- **KukuFM / PocketFM-style Audiobook Mode:** Continuous hands-free chapter autoplay (never auto-plays on page load), `-10s` / `+10s` seek (`[` / `]`), Sleep Timer (`Off / 5m / 10m / Chapter`), per-chapter durations, total runtime, and exact chapter + second resume.
- **Evidence Certainty (`"Pakka ya kachcha?"`):** Every claim is verified verbatim against the paper and rated by **Sarvam Prism** (`pakka` = measured, `lagta_hai` = hedged/suspected, `proof_kahan` = stated without proof in this paper). Listeners guess before seeing the verbatim quote and section.
- **Word-by-word yellow highlight & Line Tap:** Live yellow underline synced to 200-bin real audio peaks (`peaks.json`). Tap any line (or press `S` / **Samjha nahi**) for a simpler Hinglish breakdown without losing your playhead.
- **Ask a Doubt + Quizzes + Hear the Graph:** Ask a question about the current chapter (grounded in the paper), answer quiz checks after big ideas (missed questions return later), and hear results tables sonified as musical notes (higher pitch = higher score).
- **Accessibility first:** 100% keyboard-operable, visible 3px focus rings, `role="status"` announcements, **Calm Mode** (removes shouting/sound effects, caps loudness), and a **Sound** toggle for gentle UI paper cues.

## Can people hear doubt? (Empirical test)

Before building the certainty player, we tested 5 human listeners blind across 12 clips (2 Attention claims × 3 certainty levels × 2 versions):

| Version | Score | Result |
|---|---|---|
| **Version A (tone only)** — same neutral words, different prosody/tags | **7 / 30 (23.3%)** | Failed — listeners could not reliably hear doubt from tone alone |
| **Version B (tone + words)** — prosody + explicit Hinglish/English markers (`ये पक्का है`, `उन्हें लगता है`, `रुको, proof कहाँ है?`) | **24 / 30 (80.0%)** | Passed — every level ≥ 7/10 |

**Design decision:** Never rely on tone alone. Every claim combines explicit spoken certainty cues, on-screen text labels, and a `"Pakka ya kachcha?"` guess before revealing the verbatim quote.

## Sarvam products used

- **Sarvam Document AI (with Vision):** Parses multi-column research PDFs into structured reading-order blocks — headings, paragraphs, LaTeX equations, tables, and figure/chart descriptions.
- **Sarvam 105B (`sarvam-105b`):** Writes conversational Hinglish/English scripts (equations become words, everyday examples marked *"Here is my example"*), extracts verbatim claims, answers student doubts, and checks understanding.
- **Sarvam Prism (`sarvam-prism`):** Evaluates each verbatim claim against its supporting chunks to classify certainty (`pakka`, `lagta_hai`, `proof_kahan`) with calibrated probabilities.
- **Sarvam's latest TTS model:** Narrates papers, `"Samjha nahi"` breakdowns, and doubt answers in natural Indian English / Hinglish (`aparna_en_companion`) with emotion tags and pace/pitch control.
- **Saaras (Sarvam Speech-to-Text):** Transcribes spoken student doubts and verifies spoken numbers/terms against the script.

## Run it locally

Python 3.11+ and Node.js 18+ (for rebuilding the frontend).

```bash
pip install -r requirements.txt
copy .env.example .env          # add SARVAM_API_KEY
python server.py
```

Open **http://localhost:8000**.
- The server serves the built Next.js static export (`frontend/out/`), live generated papers (`/live/<id>/`), live PDF/arXiv ingestion (`/api/ingest`, `/api/jobs/<id>`), certainty guess tracking (`/api/guess`, `/api/guesses/summary`), and Ask a Doubt (`/api/ask`).
- To run the classic static player with no API key: `python -m http.server 8000 --directory web`.
- To rebuild the Next.js frontend:
  ```bash
  cd frontend
  npm install
  npm run build
  ```

## Generate a new paper from the CLI

```bash
python -m app.pipeline.parse <paper_id>
python -m app.pipeline.chunk <paper_id>
python -m app.pipeline.claims <paper_id>
python -m app.pipeline.build_paper <paper_id> --out frontend/public/papers/<paper_id>
```

## Known limits

- Live PDF/arXiv ingestion trims long papers to the first 10 pages so Document AI finishes in a single fast job.
- The 5-minute *Attention* story scripts and quizzes are hand-crafted; *LoRA*, *Chain-of-Thought*, and live-ingested papers are generated end-to-end by the pipeline.
- Doubts are answered from the paper's explanations/chunks, and an LLM can still make mistakes — always check the verbatim quote shown.
- In-memory rate limits and live job status reset when the server restarts (generated audio and `guesses.jsonl` persist on disk under `data/`).
- Keyboard navigation and ARIA roles are implemented, but full testing with NVDA/VoiceOver by a blind student is still pending.
