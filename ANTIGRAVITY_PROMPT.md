# First prompt for Antigravity

Setup: put `AGENTS.md`, `CLAUDE.md`, `HANDOFF.md`, `CHANGELOG.md` and `moods.json` in the root
of an empty repo, open that folder in Antigravity, and paste everything below the line.

---

## Goal
Build "Paper Padh, Yaar": a blind or low-vision student drops a research paper and HEARS it,
explained simply, with moods that change with what is happening in the paper.
Read `AGENTS.md` first and follow it. `moods.json` holds the moods and voice settings.

## The three things that make it special
1. **Maths you can hear** (inspired by T.V. Raman's AsTeR). Never spell symbols. Say the
   structure in words, and speak the top of a fraction in a slightly higher voice and the
   bottom in a lower one (separate TTS calls with different pitch, joined). Test case, from
   "Attention Is All You Need": softmax(Q K^T / sqrt(d_k)) V.
2. **Hear the graph** (inspired by NASA's sonification of telescope images). For a results table
   or a simple line chart, play the values as tones in the browser with the Web Audio API
   (higher value = higher note), then say what it means. Numbers must come from the paper's
   table. If they cannot be read reliably, describe the figure in words and say it is a
   description.
3. **Walk the paper by keyboard.** Space play or pause, Left and Right previous or next idea,
   H next heading, E next equation, G next graph or table, R repeat, S slower, F faster,
   ? "samjha nahi" (explain again with a new example), C calm mode, K list of keys.

## Moods
Each chunk gets a mood (what kind of moment it is) and a level 1 to 5 (how hard). The mood sets
the voice and a short sound cue BEFORE the sentence, so a listener knows what is coming.
Calm mode keeps the words and drops the shouting and sounds. A "pain meter" at the end names
the three hardest parts, spoken and shown.

## Screen (PROVISIONAL: the owner's UI reference is still to be added)
One page. A large drop area that is also a file button. Then: paper title, list of sections,
the current sentence in large high-contrast text, player buttons, mood name as text.
Dark and light. Everything reachable by keyboard and announced to screen readers.

## Build order and done-checks
1. Voice test script: one sample line for each mood in `moods.json`, saved as audio files.
   Done: a human has listened and marked which moods sound different.
2. `parse` and `chunk` on "Attention Is All You Need". Done: chunks as JSON, equations and
   tables kept, no broken hyphenated words or joined letters such as the "fi" ligature.
3. `script` and `mood`. Done: no chunk has symbols or citations; each is under 2,500 characters.
4. `speak` with caching, then the player. Done: the first section plays with keyboard only.
5. Maths voices, then hear the graph. Done: the test equation and one results table play.
6. `check` with speech-to-text, and a failure log (`data/<paper_id>/failures.md`) of every
   place the voice got a number or term wrong. This log is the Beta Testers story.

## Do not
No login, no database, no frontend framework, no mobile app. Do not add features outside this
prompt before steps 1 to 4 work.

## Now
Write a short plan and the file layout. Then do step 1 only and stop so I can listen.
