# Paper Padh, Yaar

![Paper Padh, Yaar — interactive demo preview](docs/demo.gif)

[Watch full demo with sound (MP4)](docs/demo.mp4) · [Static screenshot](docs/preview.png)

**Research papers read like an audiobook by a friend — with a voice that knows when to doubt.**  
Built for the **Sarvam Year-End Hackathon**.

---

## 1. The Problem

Academic PDFs are built for sighted eyes, not ears:
- Screen readers read two-column layouts, raw LaTeX equations, dense tables, and `[12]` citations verbatim — turning a 10-page paper into an unreadable wall of noise.
- Existing AI paper readers narrate a **measured experimental result** and an author's **unverified hypothesis** in the exact same confident tone.
- Most "accessible" web apps hide their accessibility controls in a corner button that a blind student cannot see, and require voice input — locking out non-speaking users.

**Who it is for:** Blind, low-vision, non-speaking, and first-time college students in India who want to understand real research papers by listening — 100% keyboard-first, with no login and no voice input required.

---

## 2. What Paper Padh, Yaar Does

### Audiobook Library & Live PDF / arXiv Pipeline
- **10-Paper Curated Library (`/paper/`):** Start listening immediately to **Attention Is All You Need** (5-minute story + 45-minute full paper), **LoRA** (`2106.09685`), and **Chain-of-Thought** (`2201.11903`), or click any of the 7 suggested iconic papers (*ResNet, RAG, BERT, DDPM, DPO, FlashAttention, Scaling Laws*) to generate audio live in 1 click.
- **Drop any PDF or arXiv link (`/` and `/paper/`):** Paste any arXiv ID/URL or upload a local PDF (up to 16 MB). The server parses, chunks, extracts & rates claims, records audio, and opens the paper straight into the player.
- **Weekend Paper Drop (`GET /api/trending`):** Syncs live trending arXiv papers (with a 6-hour disk cache + curated fallback) into a featured editorial card with `Listen now`, 1-click `Generate 5-min audio`, `Next pick`, and `Saved for weekend`.

### KukuFM / PocketFM-Style Audiobook Player (`/read/`)
- **Continuous hands-free listening:** `Audiobook` mode auto-advances to the next chapter after 1.2s (never auto-plays on page load).
- **Audio controls:** `-10s` / `+10s` seek (`[` / `]`), playback speed (`0.8× / 1× / 1.2× / 1.5×`), **Sleep Timer** (`Off / 5m / 10m / End of chapter`), per-chapter durations, total paper runtime, and exact chapter + second resume in `localStorage`.
- **Real waveform & word-by-word sync:** Every clip's 200-bin audio peaks (`peaks.json`) drive both the seekable waveform and the `#f2c230` spoken underline — never a timer guess.
- **Line Tap & `Samjha nahi` (`S`):** Tap any sentence or press `S` for a simpler Hinglish breakdown without losing your playhead.

### Evidence Certainty (`"Pakka ya kachcha?"`)
- Every main claim is verified **verbatim** against the paper's text (unmatched quotes are rejected) and rated by **Sarvam Prism** (`sarvam-prism`) plus a deterministic hedge-word cap (`suspect`, `may`, `might`, `hypothesize`, `suggest`, `seems`, `appears`, `believe` can never be rated `pakka`):
  - **`pakka`** — directly measured or shown in the paper (`"ये पक्का है, they measured this."`)
  - **`lagta_hai`** — hedged, suspected, or small-scale (`"उन्हें लगता है, they suspect…"`)
  - **`proof_kahan`** — stated as fact without proof or citation in this paper (`"रुको, proof कहाँ है?"` — means *not supported here*, never *false*)
- After listening, the student guesses **`1` Pakka**, **`2` Lagta hai**, or **`3` Proof kahan** before seeing the actual label, verbatim quote, and section.

### NotebookLM-Style 2-Host Multilingual Podcast ("Chai-Pe-Charcha")
- Open **`2-Host Podcast`** inside any chapter and pick **Hinglish, Hindi, Tamil, Telugu, Bengali, or Marathi**.
- **Sarvam 105B** writes a 4-turn back-and-forth banter between **Aparna** (curious student) and **Shubh** (friendly senior), and **Sarvam's latest TTS model** voices both hosts in parallel (`aparna_en_companion` + `shubh_enhi_companion`) stitched into one playable clip.

### Two-Way Socratic Doubt Drawer (`Ask a doubt` — `A` or `M`)
- Type a doubt (`A`) **or speak it aloud (`M`)** via **Saaras Speech-to-Text** (`POST /api/hear`).
- **Sarvam 105B** answers strictly from the paper's active chapter + notes (rejecting hallucinated numbers) and Aparna speaks the answer aloud.
- **Two-way check-back (`POST /api/grade`):** Aparna asks a 1-line check-back question in a lime `"Your turn · Check-back"` card; you reply in your own words and she grades your understanding with voice feedback.

---

## 3. Empirical Study: Can People Hear Doubt in Voice Alone?

Before building the certainty player, we ran a blind test (`scripts/certainty_test.py`) with **5 human listeners** across **12 clips** (2 claims from *Attention Is All You Need* × 3 certainty levels × 2 versions):

| Version | Design | Score (5 listeners) | Per-level minimum | Outcome |
|---|---|---:|---:|---|
| **Version A (Tone only)** | Exact same neutral words; only prosody & emotion tags varied | **7 / 30 (23.3%)** | 1 / 10 | **Failed** — listeners could not reliably distinguish certainty from tone alone |
| **Version B (Tone + Words)** | Same delivery + explicit Hinglish/English markers (`ये पक्का है`, `उन्हें लगता है`, `रुको, proof कहाँ है?`) | **24 / 30 (80.0%)** | ≥ 7 / 10 | **Passed** |

**Product takeaway:** Never rely on prosody alone to communicate scientific certainty. Paper Padh, Yaar always combines explicit spoken certainty cues, on-screen labels, and a `"Pakka ya kachcha?"` guess before revealing the verbatim quote.

---

## 4. Accessibility Architecture (Built for Blind & Non-Speaking Students)

1. **WCAG 2.4.1 First-Tab-Stop Discovery:** The very first element inside `<body>` is a screen-reader orientation summary + high-contrast Accessibility Quick-Start Bar (`Tab` once → `Enter` turns on Stereo Voice Guide; `Tab` twice → skips straight to the audio player). Blind users running NVDA/JAWS/VoiceOver hear it immediately on page load without needing to see any button.
2. **Global Stereo Voice Guide (`V` key or `Voice Guide` header pill):** Moving the cursor or Tabbing over any card, button, or chapter plays a subtle **stereo-panned** harmonic ping (`StereoPannerNode`: left items pan left, right items pan right, vertical position shifts pitch `540 Hz → 340 Hz`) and speaks the element's purpose aloud. Off by default so it never collides with NVDA/VoiceOver.
3. **First-Time Guided Tour with Zone Frequency Earcons:** Walks first-time visitors privately (`localStorage`, no IP tracking) through the 4 reader zones with distinct rising tones (`330 Hz` Chapters → `440 Hz` Player → `523 Hz` Pakka ya kachcha → `659 Hz` Doubt & 2-Host Podcast) + a **`Hear step`** voice button.
4. **Spoken Audio Guide (`G` key):** Announces exact paper, chapter number, section, and available keys aloud.
5. **Calm Mode (`C` key):** Immediately drops volume to `0.65`, removes shouting/sound effects, and disables UI chimes.
6. **100% Keyboard Operable (`?` key opens the cheat-sheet):**

| Key | Action |
|---|---|
| `Tab` (first press) | Accessibility Quick-Start Bar (Stereo Voice Guide / Skip to player) |
| `V` | Toggle Stereo Voice Guide globally |
| `Space` | Play / Pause |
| `←` / `→` (or `P` / `N`) | Previous / Next chapter |
| `[` / `]` | Seek `-10s` / `+10s` |
| `1` / `2` / `3` | Answer `"Pakka ya kachcha?"` or Quiz |
| `S` | `Samjha nahi` (simpler Hinglish breakdown) |
| `A` / `M` | Ask a doubt by typing (`A`) or speaking via Saaras (`M`) |
| `G` | Spoken Audio Guide ("Where am I?") |
| `C` | Toggle Calm Mode |
| `?` | Toggle Keyboard Shortcuts cheat-sheet (`Esc` closes any drawer) |

---

## 5. Sarvam Products Used (All 5 End-to-End)

| Sarvam Product | Role in Paper Padh, Yaar | Module / Endpoint |
|---|---|---|
| **Sarvam Document AI (with Vision)** | Parses multi-column research PDFs into structured reading-order blocks — headings, paragraphs, LaTeX equations, tables, charts, and figure descriptions | `app/pipeline/parse.py`, `app/sarvam.py` |
| **Sarvam 105B (`sarvam-105b`)** | Rewrites chunks into conversational Hinglish/English scripts, extracts verbatim main claims, scripts 2-host multilingual podcasts, answers student doubts, and grades check-back replies | `app/pipeline/script.py`, `claims.py`, `build_paper.py`, `app/doubt.py`, `server.py` |
| **Sarvam Prism (`sarvam-prism`)** | Evaluates each verbatim claim against its supporting chunks (`POST /v2/systemone`) to classify certainty (`pakka`, `lagta_hai`, `proof_kahan`) with calibrated probabilities | `app/pipeline/claims.py`, `app/sarvam.py` |
| **Sarvam's latest TTS model** | Narrates papers, `"Samjha nahi"` breakdowns, doubt answers, and 2-host **Aparna + Shubh** podcasts across 6 Indian languages with emotion/pace control (cached by hash) | `app/pipeline/speak.py`, `build_paper.py`, `app/doubt.py`, `server.py` |
| **Saaras (Sarvam Speech-to-Text)** | Transcribes spoken student doubts (`Speak (M)`) and verifies spoken numbers/terms against scripts | `app/sarvam.py`, `POST /api/hear` |

---

## 6. Architecture & Pipeline

![Paper Padh, Yaar — How It Works](docs/workflow.jpg)

```mermaid
flowchart LR
    A["1. Drop PDF / arXiv<br/>Upload PDF or pick from 10-Paper Library"] --> B["2. Parse & Chunk<br/>Sarvam Document AI<br/>(headings, equations, tables)"]
    B --> C["3. Rate Certainty<br/>Sarvam 105B + Sarvam Prism<br/>(Pakka / Lagta hai / Proof kahan)"]
    C --> D["4. Speak & Podcast<br/>Sarvam's latest TTS model<br/>(Aparna + Shubh in 6 languages)"]
    D --> E["5. Listen & Ask<br/>Audiobook Player +<br/>Stereo Voice Guide"]
    E -->|"Speak Doubt (Saaras STT) → Answer & Check-Back (Sarvam 105B)"| D
```

```text
PDF / arXiv URL
   │
   ▼  1. Parse   (app/pipeline/parse.py   — Sarvam Document AI, 10-page jobs, cached by PDF hash)
   ▼  2. Chunk   (app/pipeline/chunk.py   — one idea per chunk, skips references, keeps equations/tables)
   ▼  3. Claims  (app/pipeline/claims.py  — Sarvam 105B verbatim check + Sarvam Prism certainty rating)
   ▼  4. Script  (app/pipeline/build_paper.py / script.py — Hinglish/English speech, app/speakable.py checks)
   ▼  5. Speak   (app/pipeline/speak.py   — Sarvam's latest TTS model, cached by hash, 200-bin peaks.json)
   ▼  6. Play    (frontend/ Next.js App Router + Tailwind v4 static export served by server.py)
```

### Server Endpoints (`server.py`)
- `GET /api/health` — checks whether `SARVAM_API_KEY` is configured on the server
- `GET /api/papers` — lists static + live-generated papers
- `GET /api/trending` — syncs live Weekend Paper Drops (6h disk cache + curated fallback)
- `POST /api/ingest` + `GET /api/jobs/<job_id>` — live arXiv/PDF ingestion with stage progress
- `GET /live/<paper_id>/<file>` — serves live-generated audio (`HTTP 206` Range) & JSON safely
- `POST /api/ask` + `POST /api/grade` — two-way Socratic doubt & check-back grading
- `POST /api/hear` — Saaras Speech-to-Text transcription for spoken doubts
- `POST /api/podcast` — 2-Host multilingual podcast (`en-IN`, `hi-IN`, `ta-IN`, `te-IN`, `bn-IN`, `mr-IN`, cached by hash)
- `POST /api/guess` + `GET /api/guesses/summary` — `"Pakka ya kachcha?"` guess tracking (no PII, no IPs)

---

## 7. Run Locally

**Requirements:** Python 3.11+ and Node.js 18+ (only needed if rebuilding the frontend).

```bash
# 1. Install Python dependencies
pip install -r requirements.txt

# 2. Configure API keys (kept strictly local; .env is gitignored)
copy .env.example .env          # Windows (or: cp .env.example .env)
# Add SARVAM_API_KEY inside .env

# 3. Build the Next.js static frontend (optional if frontend/out already exists)
cd frontend
npm install
npm run build
cd ..

# 4. Start the full-stack server
python server.py
```

Open **http://localhost:8000**.
- To run the classic static player offline with zero API keys: `python -m http.server 8000 --directory web`.
- To generate a new paper from the CLI:
  ```bash
  python -m app.pipeline.parse <paper_id>
  python -m app.pipeline.chunk <paper_id>
  python -m app.pipeline.claims <paper_id>
  python -m app.pipeline.build_paper <paper_id> --out frontend/public/papers/<paper_id>
  ```
- Before committing or making a repo public, verify no secrets leaked:
  ```bash
  python scripts/check_private.py
  ```

---

## 8. Deploy Online

- **Static Preview (Vercel, 2 mins):** Import this repo on Vercel with **Root Directory = `frontend`**. All 3 pre-built papers (*Attention*, *LoRA*, *Chain-of-Thought*), Audiobook Mode, Stereo Voice Guide, and `"Pakka ya kachcha?"` work out of the box with no API keys exposed.
- **Full-Stack Single Service (Railway / Render):**
  - Build command: `pip install -r requirements.txt && cd frontend && npm ci && npm run build`
  - Start command: `python server.py`
  - Set `SARVAM_API_KEY`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER=aparna_en_companion`, `SARVAM_TTS_LANGUAGE=en-IN` in the host's environment variables. Rate limits default to `ASK_PER_HOUR=15`, `ASK_PER_DAY=150`, `INGEST_PER_HOUR=10`, `INGEST_PER_DAY=50`.

---

## 9. Known Limits

- Live PDF/arXiv ingestion trims PDFs longer than 10 pages to the first 10 pages so Document AI finishes in a single fast job.
- The 5-minute *Attention Is All You Need* story scripts and quizzes were hand-crafted; *LoRA*, *Chain-of-Thought*, and live-ingested papers are generated end-to-end by the pipeline.
- Doubt answers and 2-host podcasts are grounded in the paper's extracted text, but LLMs can still make mistakes — always verify against the verbatim quote shown.
- In-memory rate limits and active job status reset on server restart (generated audio, caches, and `data/guesses.jsonl` persist on disk).
- WCAG landmarks, First-Tab-Stop skip controls, Stereo Voice Guide, and ARIA live regions are implemented, but full hands-on validation with a blind student on NVDA and VoiceOver is still planned.
