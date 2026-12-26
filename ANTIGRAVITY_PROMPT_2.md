# Prompt 2 for Antigravity: a voice that knows when to doubt

Read `AGENTS.md`, `docs/hinglish-style.md` and the top of `CHANGELOG.md` first, and follow them.
One exception: the frontend is now the Next.js app in `frontend/`. Keep it. Do not rebuild it.

## Goal
Paper apps read a proven result and a guess in the same confident tone. Ours must sound only as
sure as the evidence in the paper. After each claim the listener guesses: "Pakka ya kachcha?"
Those guesses also show whether people can hear certainty in Sarvam's latest TTS model.

Who it is for: Indian college students reading their first research papers.
Deadline: finish by the evening of 29 December. Entries close at 12 AM IST on 30 December.

## The three levels

| id | Use when | Delivery | Words that must be in the line |
|---|---|---|---|
| `pakka` | The paper measured it or showed it | firm, slightly quick, `<happy>` or no tag | "ये पक्का है" or "they measured this" |
| `lagta_hai` | The authors say suspect, may, hypothesize, suggest, or the test was small | slower, a pause before the claim, `<confused>` | "उन्हें लगता है" or "they suspect" |
| `proof_kahan` | It is stated as fact, but the paper gives no result, reasoning or citation for it | stops first, low and slow | "रुको, proof कहाँ है?" |

These deliveries are starting points. Step 1 decides the final settings.
Never show certainty by tone alone. The words and an on-screen text label must say it too.
`proof_kahan` means "not supported in this paper", never "false". If the paper cites another work
for the claim, say so, and do not use this level.

## Rules for this work
- Do one step, show the result, then STOP and wait for my "go".
- Before any paid run, print the number of requests and characters, and wait for my yes.
- Read Sarvam's current docs before each new API call. Do not guess parameter names.
- Reuse `app/sarvam.py` (cached calls), `app/speakable.py` and `speak_one` in `app/pipeline/speak.py`.
- Never read out, print or commit anything from `.env`. Log error types, not error messages,
  because a message can contain the private model id.
- Say what you tested and what you did not. Never write "verified" without showing the output.
- Do not push, deploy, or create accounts. I do that.
- After each step: run `python scripts/check_private.py`, add a `CHANGELOG.md` line, and commit.
  If the check says STOP, do not commit. Tell me.

## Step 1: can people hear doubt? (do this first)
Write `scripts/certainty_test.py`. Use these two claims from "Attention Is All You Need":
- Table 2: the big Transformer scored 28.4 BLEU on English to German.
- Section 3.2.1: "We suspect" large dot products push softmax into regions with tiny gradients.

Make 12 clips: 2 claims x 3 levels x 2 versions.
- Version A, tone only: exactly the same neutral words at all three levels.
- Version B, tone and words: adds the level's words from the table.

This is a voice test, so some clips will say a claim with the wrong certainty on purpose. Keep them
in `data/certainty_test/`, which is not published, and never reuse them in the app.

Also make `data/certainty_test/index.html`: a page that plays the clips in random order, hides the
level, asks for one of the three levels, and shows a table of intended level against guessed level,
separately for A and B. Works by keyboard. Never auto-plays. It has a button that copies the results.

Done when: the clips play, and the page counts correctly on made-up answers. Then STOP.
I will test 5 friends. Version A passes if at least 24 of the 30 guesses are right and every level
gets at least 6 of 10. If A fails but B passes, we continue and rely on the words. If both fail,
stop the whole plan and write the result in `HANDOFF.md`.

## Step 2: make the live app honest
- `frontend/src/app/paper/page.tsx`: remove the made-up progress ("3 / 3 ideas", "2 / 4 ideas") and
  the wrong "4 papers, 14 ideas". Use real saved progress from `readProgress` and real counts.
  Papers that are not ready show only "Coming soon".
- `frontend/src/app/page.tsx`: "Drop a paper in" is not true yet. Describe what works today.
- `cuts/attention.json`, piece `s4`: it says "Huge scores do that to softmax" as a fact. The paper
  only suspects it. Rewrite the line so it says "they suspect". Check every other piece against
  `data/attention/chunks.json` for the same mistake and list what you find.
- Re-record only the changed lines, then update `web/story/`, `frontend/public/story/` and its
  `peaks.json` (`scripts/build_peaks.py`).

Done when: `npm run build` passes and a fresh browser profile shows no progress.

## Step 3: find and rate the claims
Write `app/pipeline/claims.py`: `python -m app.pipeline.claims <paper_id>` creates
`data/<paper_id>/claims.json`.
1. Sarvam 105B picks 6 to 8 main claims. For each: an exact quote, chunk id, section, a plain
   one-sentence version, and the ids of chunks that support it.
2. Code rejects any claim whose quote is not in that chunk word for word (ignore spacing only).
   Retry once, then drop it.
3. Sarvam Prism (`POST /v2/systemone`, model `sarvam-prism`) gets the quote and supporting chunks,
   and answers one `choice` question with the three level ids as options. Save all probabilities.
4. Code sets a limit: hedge words in the quote (suspect, may, might, hypothesize, suggest, seems,
   appears, believe) mean the level can never be `pakka`.
5. If the rule and Prism disagree, or Prism's top probability is under 0.7, choose the less certain
   level and set `needs_review: true`.

Prism's probability is how sure Prism is of its label. It is not the chance the claim is true. Never
present it to users as that.

Write a readable `claims_review.md` with quote, level, reason and probabilities. Run it on Attention
first. Expected: the 28.4 BLEU claim is `pakka`, and the "We suspect" claim is `lagta_hai`.
STOP. I approve every level by hand before any audio is made. Then run LoRA (arXiv 2106.09685) and
Chain-of-Thought (arXiv 2201.11903) the same way, starting from `parse` and `chunk`.

## Step 4: write, speak and play the claims
- Write each approved claim as a 20 to 40 second script: a hook, a simple picture ("Here is my
  example"), the claim with its level's words, and where it is in the paper. It must pass
  `app/speakable.py`. No number that is not in the source.
- Record with the settings that won Step 1. Also make a calm version with no shouting or sounds.
- In the reader, after the claim, ask "Pakka ya kachcha?" with three buttons and keys 1, 2, 3.
  Then show the level, the exact quote and the section, and say why. A wrong guess returns at the end.
- The question must not give away the answer. Play Version A (tone only) before the guess if it
  passed Step 1, and Version B after it. If A failed, ask before you reveal the label.
- Keep the current design, keyboard map, calm mode and focus handling. Announce results with
  `role="status"`.

Done when: one paper plays from start to finish by keyboard alone, with no console errors, at 375 px
and 1280 px wide.

## Step 5: save the guesses
- Add `POST /api/guess` to `server.py`: paper id, claim id, language, version, intended level,
  guessed level, time. No name, email, IP address or free text. Check every value against known ids.
  Rate-limit it separately from the paid calls.
- Add `GET /api/guesses/summary`: counts only.
- Add a small "Can people hear doubt?" page with the intended against guessed table and the total
  number of guesses. Do not draw conclusions from fewer than 30 guesses. Say "too early".
- The app must still work when the server is down.
- `frontend/` is a static export on Vercel, so `/api/*` needs a rewrite to the Python host.
  Many free hosts delete local files on restart. Tell me my storage options before choosing one.

## Step 6: a second language
Ask me which language, because a native speaker must check it. Say the same claims at the same levels.
Write them directly in that language instead of translating word for word, and keep technical terms in
English. Confirm in the docs that the voice supports it. `app/speakable.py` accepts only Latin and
Devanagari, so add a check for the new script instead of switching checks off. Record it only
after the native speaker approves the text.

## Only if Steps 1 to 6 are finished
1. Paste an arXiv link: queue it, show real progress, reuse finished papers, and cap new papers per
   day for everyone together. Machine-made levels must be labelled "not checked by a person".
2. Explain it back: the listener explains one claim by voice or text, and the voice doubts them if
   they sound surer than the paper. Reuse `app/doubt.py`.

## Do not build
Accounts, payments, open PDF upload, 10 languages, a mobile app, new visual designs, or voice training.

## Last step, 29 December
Update `README.md`: the problem, who it is for, how it works, Sarvam products used, setup, what the
guess data shows, and known limits. Write a 60 second demo script that plays the same claim at two
levels in the first 10 seconds. Draft private feedback for Sarvam from the guess table and the failed
clips. Keep that draft out of the repo.

## Now
Reply with your plan for Step 1 in under 15 lines, including the request and character count.
Then wait for my yes.
