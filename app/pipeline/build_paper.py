"""Build a playable paper folder (paper.json, peaks.json, audio/*.mp3) from claims.json.

    python -m app.pipeline.build_paper lora --out frontend/public/papers/lora
    python -m app.pipeline.build_paper cot --out frontend/public/papers/cot

Reads data/<paper_id>/claims.json and data/<paper_id>/chunks.json.
Writes <out_dir>/paper.json, <out_dir>/peaks.json, and <out_dir>/audio/<id>.mp3 (+ _again.mp3).
"""

import argparse
import array
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import imageio_ffmpeg

from app.config import env, paper_dir
from app.hinglish import ACRONYMS, problems as hinglish_problems
from app.pipeline.speak import is_expressive_model, speak_one
from app.sarvam import chat
from app.speakable import ALLOWED, CITATION, DEVANAGARI, LINK, problems as speakable_problems

BINS = 200
PEAKS_SAMPLE_RATE = 16000
MAX_SPOKEN_CHARS = 450

CERTAINTY_OPENERS = {
    "pakka": "ये पक्का है, they measured this.",
    "lagta_hai": "उन्हें लगता है, they suspect…",
    "proof_kahan": "रुको, proof कहाँ है? …",
}

CERTAINTY_MOODS = {
    "pakka": "wow",
    "lagta_hai": "curious",
    "proof_kahan": "doubt",
}

CERTAINTY_DIFFICULTY = {
    "pakka": 2,
    "lagta_hai": 3,
    "proof_kahan": 3,
}

# Common ALL CAPS tokens in ML papers that are not in app.hinglish.ACRONYMS.
# Spaced or title-cased so TTS reads them naturally and hinglish.problems passes.
KNOWN_CAPS_REPLACEMENTS = {
    "GPT": "G P T",
    "LLM": "L L M",
    "LLMS": "L L Ms",
    "BERT": "Bert",
    "GLUE": "Glue",
    "MNLI": "M N L I",
    "SST": "S S T",
    "ROUGE": "Rouge",
    "GSM": "G S M",
    "SVAMP": "Svamp",
    "ASDIV": "Asdiv",
    "MAWPS": "Mawps",
    "CSQA": "C S Q A",
    "BIG": "Big",
    "BENCH": "Bench",
    "VRAM": "V Ram",
    "RAM": "Ram",
    "CPU": "C P U",
    "CPUS": "C P Us",
    "MATH": "Math",
    "COT": "CoT",
    "LORA": "LoRA",
    "NLG": "N L G",
    "NLU": "N L U",
    "SQL": "S Q L",
    "DART": "Dart",
    "E2E": "E two E",
    "WEB": "Web",
    "QA": "Q A",
    "PALM": "PaLM",
    "LAMDA": "LaMDA",
    "UL2": "U L two",
    "T5": "T five",
    "OPT": "O P T",
    "SGD": "S G D",
    "ADAM": "Adam",
    "ADAMW": "Adam W",
}

SCRIPT_SYSTEM = """You are a friend explaining one key claim from a research paper aloud to a blind student.
Everything you write will be read by text-to-speech. Keep it punchy, warm, and brief: 3 to 4 short sentences (about 40 to 65 words total).

MANDATORY STRUCTURE:
1. Start with the EXACT opener given in the user prompt (do not change a single character of it).
2. Give a plain, everyday explanation of the claim (1 short sentence).
3. Include a tiny concrete picture starting with "Here is my example:" (1 short sentence).
4. Mention the section naturally (e.g., "In Section 4," or "From the Abstract,").

STRICT SPEECH RULES:
- Simple spoken English. Do NOT add extra Hindi words beyond the given opener (and never write Hindi in Roman letters).
- End English sentences with . ? or ! (never । after English).
- NO symbols at all: no = + * / ^ _ % < > [ ] { } | # ~ $ @ & \\ — write words like "percent", "times", "plus".
- NO citations like [12] or "et al", NO URLs.
- NO ALL CAPS words of 3+ letters except real acronyms (BLEU, GPU, TPU, RNN, CNN, LSTM, NLP, API, SOTA, FLOPS, WMT, AI, ML, OK). Write "G P T" instead of "GPT", "L L M" instead of "LLM", "LoRA" instead of "LORA", "CoT" instead of "COT".
- Never invent facts not in the paper.

Reply with ONLY the spoken script text, nothing else."""


def _replace_caps_word(match: re.Match) -> str:
    word = match.group(0)
    if len(word) < 3 or not word.isupper() or word in ACRONYMS:
        return word
    if word in KNOWN_CAPS_REPLACEMENTS:
        return KNOWN_CAPS_REPLACEMENTS[word]
    if len(word) <= 4:
        return " ".join(word)
    return word.capitalize()


def sanitize_for_speech(text: str, max_chars: int = MAX_SPOKEN_CHARS) -> str:
    """Clean symbols, citations, links, ALL CAPS, and sentence endings so speakable/hinglish checks pass."""
    t = (text or "").strip()
    # Remove enclosing quotes or markdown fences
    t = re.sub(r"^```[a-zA-Z]*\s*|\s*```$", "", t).strip()
    if len(t) >= 2 and ((t[0] == '"' and t[-1] == '"') or (t[0] == "'" and t[-1] == "'")):
        t = t[1:-1].strip()

    # Strip citations and links
    t = CITATION.sub("", t)
    t = LINK.sub("", t)

    # Replace common math/prose symbols with spoken words
    replacements = [
        ("%", " percent"),
        ("&", " and "),
        ("+", " plus "),
        ("=", " equals "),
        ("/", " per "),
        ("~", " about "),
        ("×", " times "),
        ("≈", " about "),
        ("≤", " at most "),
        ("≥", " at least "),
        ("<", " less than "),
        (">", " more than "),
        ("*", ""),
        ("_", " "),
        ("#", " number "),
        ("$", ""),
        ("^", " to the power "),
        ("[", " "),
        ("]", " "),
        ("{", " "),
        ("}", " "),
        ("|", " "),
        ("\\", " "),
    ]
    for sym, word in replacements:
        t = t.replace(sym, word)

    # Drop any remaining disallowed symbols
    cleaned = []
    for ch in t:
        if (ch.isascii() and ch.isalnum()) or ch in ALLOWED or DEVANAGARI.match(ch):
            cleaned.append(ch)
        else:
            cleaned.append(" ")
    t = "".join(cleaned)

    # Fix ALL CAPS words
    t = re.sub(r"\b[A-Z]{3,}\b", _replace_caps_word, t)

    # Collapse whitespace
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"\s+([.,!?;:।])", r"\1", t)

    # Fix sentence-final punctuation mismatch for Hindi vs English
    def _fix_end(m: re.Match) -> str:
        sent = m.group(0)
        tokens = re.findall(r"[A-Za-z]+|[ऀ-ॿ]+", sent)
        if not tokens:
            return sent
        hindi_end = bool(DEVANAGARI.match(tokens[-1]))
        if hindi_end and sent.endswith("."):
            return sent[:-1] + "।"
        if not hindi_end and sent.endswith("।"):
            return sent[:-1] + "."
        return sent

    t = re.sub(r"[^.!?।]+[.!?।]", _fix_end, t)

    # Trim cleanly to max_chars on a sentence or word boundary if needed
    if len(t) > max_chars:
        cut = t[:max_chars]
        last_end = max(cut.rfind("."), cut.rfind("!"), cut.rfind("?"), cut.rfind("।"))
        if last_end >= max_chars // 2:
            t = cut[:last_end + 1].strip()
        else:
            t = cut.rsplit(" ", 1)[0].rstrip(",;:-") + "."
    return t


def _ensure_opener(script: str, level: str) -> str:
    opener = CERTAINTY_OPENERS.get(level, CERTAINTY_OPENERS["lagta_hai"])
    if script.startswith(opener):
        return script
    # Strip partial/near-duplicate opener if LLM altered it slightly
    for candidate in CERTAINTY_OPENERS.values():
        prefix = candidate.split(",")[0]
        if script.startswith(prefix):
            rest = script[len(prefix):].lstrip(" ,.…?")
            return f"{opener} {rest}".strip()
    return f"{opener} {script}".strip()


def _fallback_script(claim: dict) -> str:
    level = claim.get("level", "lagta_hai")
    opener = CERTAINTY_OPENERS.get(level, CERTAINTY_OPENERS["lagta_hai"])
    raw_sec = claim.get("section", "the paper")
    if raw_sec.isupper():
        raw_sec = raw_sec.title()
    section = sanitize_for_speech(raw_sec, max_chars=60).rstrip(".")
    plain = sanitize_for_speech(claim.get("plain") or claim.get("quote", ""), max_chars=240).rstrip(".")
    text = f"{opener} In {section}, {plain}. Here is my example: think of checking the receipt before trusting the bill."
    return sanitize_for_speech(text, max_chars=MAX_SPOKEN_CHARS)


def _fallback_again(claim: dict) -> str:
    plain = sanitize_for_speech(claim.get("plain") or claim.get("quote", ""), max_chars=340).rstrip(".")
    text = f"In simple words, {plain}."
    return sanitize_for_speech(text, max_chars=MAX_SPOKEN_CHARS)


def build_claim_script(claim: dict, paper_title: str) -> str:
    """Generate a concise spoken script for one claim using Sarvam chat, with deterministic fallback."""
    level = claim.get("level", "lagta_hai")
    opener = CERTAINTY_OPENERS.get(level, CERTAINTY_OPENERS["lagta_hai"])
    section = claim.get("section") or "the paper"
    plain = claim.get("plain") or ""
    quote = claim.get("quote") or ""

    user_prompt = (
        f"Paper: {paper_title}\n"
        f"Section: {section}\n"
        f"Certainty level: {level}\n"
        f"EXACT opener to start with: {opener}\n"
        f"Plain claim: {plain}\n"
        f"Verbatim quote: {quote}\n\n"
        f"Write the spoken script now (MUST start with the exact opener, 3-4 brief sentences)."
    )
    messages = [
        {"role": "system", "content": SCRIPT_SYSTEM},
        {"role": "user", "content": user_prompt},
    ]

    try:
        raw = chat(messages, temperature=0.35, max_tokens=8000, reasoning_effort="low", cache_tag="build_paper_v2")
        script = sanitize_for_speech(_ensure_opener(raw.strip(), level), max_chars=MAX_SPOKEN_CHARS)
        probs = speakable_problems(script) + hinglish_problems(script)
        if not probs and len(script) <= MAX_SPOKEN_CHARS and script.startswith(opener):
            return script
        # One targeted repair pass if checks failed
        repair_messages = messages + [
            {"role": "assistant", "content": raw},
            {
                "role": "user",
                "content": (
                    f"Fix these issues and return ONLY the corrected script in 3 brief sentences starting with '{opener}': "
                    + "; ".join(probs or ["too long or missing opener"])
                ),
            },
        ]
        repaired = chat(repair_messages, temperature=0.2, max_tokens=8000, reasoning_effort="low", cache_tag="build_paper_v2_fix")
        script2 = sanitize_for_speech(_ensure_opener(repaired.strip(), level), max_chars=MAX_SPOKEN_CHARS)
        if not speakable_problems(script2) and not hinglish_problems(script2) and len(script2) <= MAX_SPOKEN_CHARS:
            return script2
    except Exception as e:
        print(f"  Script chat fallback for {claim.get('id')}: {type(e).__name__}", flush=True)

    return _fallback_script(claim)


def wav_to_mp3(wav_bytes: bytes, mp3_path: Path, ffmpeg_exe: str) -> None:
    """Encode WAV bytes to mono 64k MP3 via imageio-ffmpeg."""
    mp3_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            ffmpeg_exe, "-y", "-loglevel", "error",
            "-f", "wav", "-i", "pipe:0",
            "-ac", "1", "-b:a", "64k", "-f", "mp3", str(mp3_path),
        ],
        input=wav_bytes,
        capture_output=True,
        check=True,
    )


def mp3_peaks_and_duration(mp3_path: Path, ffmpeg_exe: str) -> tuple[list[float], float]:
    """Compute 200-bin normalized peaks and exact duration in seconds (matches scripts/build_peaks.py)."""
    proc = subprocess.run(
        [
            ffmpeg_exe, "-loglevel", "error", "-i", str(mp3_path),
            "-f", "s16le", "-acodec", "pcm_s16le", "-ac", "1",
            "-ar", str(PEAKS_SAMPLE_RATE), "pipe:1",
        ],
        capture_output=True,
        check=True,
    )
    samples = array.array("h")
    samples.frombytes(proc.stdout)
    n = len(samples)
    if n == 0:
        return [0.0] * BINS, 0.0
    duration = round(n / PEAKS_SAMPLE_RATE, 2)
    step = n / BINS
    raw = []
    for i in range(BINS):
        a = int(i * step)
        b = max(a + 1, int((i + 1) * step))
        chunk = samples[a:b]
        peak = max((abs(s) for s in chunk), default=0)
        raw.append(peak)
    mx = max(raw) or 1
    peaks = [round(v / mx, 2) for v in raw]
    return peaks, duration


def _select_claims(claims: list[dict], max_claims: int) -> list[dict]:
    """Take up to max_claims while ensuring diverse certainty levels if available."""
    if len(claims) <= max_claims:
        return claims
    chosen_indices = []
    seen_levels = set()
    # First ensure at least one of each present certainty level
    for i, c in enumerate(claims):
        lvl = c.get("level")
        if lvl not in seen_levels and len(chosen_indices) < max_claims:
            chosen_indices.append(i)
            seen_levels.add(lvl)
    # Fill remaining slots in original order
    for i in range(len(claims)):
        if len(chosen_indices) >= max_claims:
            break
        if i not in chosen_indices:
            chosen_indices.append(i)
    chosen_indices.sort()
    return [claims[i] for i in chosen_indices]


def build_playable_paper(paper_id: str, out_dir: Path, max_claims: int = 6) -> dict:
    """Build paper.json, peaks.json, and audio/*.mp3 for a paper from its claims.json."""
    out_dir = Path(out_dir)
    audio_dir = out_dir / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)

    pdir = paper_dir(paper_id)
    claims_data = json.loads((pdir / "claims.json").read_text(encoding="utf-8"))
    chunks_path = pdir / "chunks.json"
    chunks_data = json.loads(chunks_path.read_text(encoding="utf-8")) if chunks_path.exists() else {}

    title = claims_data.get("title") or chunks_data.get("title") or paper_id
    all_claims = claims_data.get("claims", [])
    selected = _select_claims(all_claims, max_claims)

    model = env("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    speaker = env("SARVAM_TTS_SPEAKER", "aparna_en_companion")
    language = env("SARVAM_TTS_LANGUAGE", "en-IN")
    expressive = is_expressive_model(model)
    model_label = "expressive" if expressive else "flash"
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()

    print(
        f"Building playable paper '{paper_id}' ({len(selected)}/{len(all_claims)} claims) -> {out_dir} "
        f"| voice={speaker} | model={model_label}",
        flush=True,
    )

    # Step 1: Generate spoken scripts + again texts
    prepared = []
    for idx, c in enumerate(selected, 1):
        cid = c.get("id") or f"cl{idx:02d}"
        level = c.get("level", "lagta_hai")
        mood = CERTAINTY_MOODS.get(level, "curious")
        script_text = build_claim_script(c, title)
        again_text = _fallback_again(c)

        # Final safety verification
        p1 = speakable_problems(script_text) + hinglish_problems(script_text)
        if p1:
            script_text = _fallback_script(c)
        p2 = speakable_problems(again_text) + hinglish_problems(again_text)
        if p2:
            again_text = "In simple words, this is one of the main findings reported in this section."

        prepared.append({
            "id": cid,
            "claim": c,
            "mood": mood,
            "difficulty": CERTAINTY_DIFFICULTY.get(level, 2),
            "text": script_text,
            "again_text": again_text,
        })
        print(f"  [{idx:02d}/{len(selected):02d}] {cid} ({level:<11}) {len(script_text):>3} chars | again {len(again_text):>3} chars", flush=True)

    # Step 2: Synthesize TTS (main + again) in parallel and convert to mono 64k MP3
    tts_jobs = []
    for item in prepared:
        cid = item["id"]
        tts_jobs.append((cid, item["text"], item["mood"], audio_dir / f"{cid}.mp3"))
        tts_jobs.append((f"{cid}_again", item["again_text"], "ruko", audio_dir / f"{cid}_again.mp3"))

    def _synth_one(job):
        clip_id, text, mood_id, mp3_path = job
        wav_bytes, info = speak_one(
            clip_id, text, mood_id, model, speaker, language,
            expressive=expressive, calm=False, dry_run=False,
        )
        wav_to_mp3(wav_bytes, mp3_path, ffmpeg_exe)
        return clip_id, info

    with ThreadPoolExecutor(max_workers=3) as pool:
        futs = {pool.submit(_synth_one, job): job for job in tts_jobs}
        for fut in as_completed(futs):
            clip_id, _, _, _ = futs[fut]
            try:
                _, info = fut.result()
                status = "cached" if info["new_requests"] == 0 else f"new:{info['new_requests']}"
                print(f"  TTS {clip_id:<12} {info['chars']:>3} chars  {info['seconds']:>5.1f}s  {status}", flush=True)
            except Exception as e:
                print(f"  TTS {clip_id:<12} FAILED: {type(e).__name__}", flush=True)
                raise

    # Step 3: Build paper.json
    pieces = []
    for item in prepared:
        c = item["claim"]
        cid = item["id"]
        pieces.append({
            "id": cid,
            "section": c.get("section") or "Main claim",
            "mood": item["mood"],
            "level": item["difficulty"],
            "text": item["text"],
            "audio": f"audio/{cid}.mp3",
            "again": {
                "text": item["again_text"],
                "audio": f"audio/{cid}_again.mp3",
            },
            "certainty": {
                "level": c["level"],
                "quote": c["quote"],
                "section": c["section"],
                "prism_probabilities": c["prism_probabilities"],
                "needs_review": c["needs_review"],
            },
        })

    paper_payload = {
        "id": paper_id,
        "title": title,
        "lang": language,
        "pieces": pieces,
    }
    paper_json_path = out_dir / "paper.json"
    paper_json_path.write_text(json.dumps(paper_payload, ensure_ascii=False, indent=1), encoding="utf-8")

    # Step 4: Build peaks.json
    peaks_map = {}
    durations_map = {}
    for mp3 in sorted(audio_dir.glob("*.mp3")):
        key = f"audio/{mp3.name}"
        peaks, dur = mp3_peaks_and_duration(mp3, ffmpeg_exe)
        peaks_map[key] = peaks
        durations_map[key] = dur

    peaks_payload = {"bins": BINS, "peaks": peaks_map, "durations": durations_map}
    peaks_json_path = out_dir / "peaks.json"
    peaks_json_path.write_text(json.dumps(peaks_payload, separators=(",", ":")), encoding="utf-8")

    print(
        f"Done '{paper_id}': {len(pieces)} pieces, {len(peaks_map)} MP3s, "
        f"peaks.json={peaks_json_path.stat().st_size} bytes",
        flush=True,
    )
    return paper_payload


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("paper_id")
    ap.add_argument("--out", required=True, help="Output directory (e.g. frontend/public/papers/lora)")
    ap.add_argument("--max-claims", type=int, default=6)
    args = ap.parse_args()
    build_playable_paper(args.paper_id, Path(args.out), max_claims=args.max_claims)
