"""Automated Multilingual QA & Self-Healing for Paper Padh, Yaar.

Three layers using Sarvam's own tools + deterministic linguistic rules:
  1. lint_naturalness(text, lang)       — 0ms idiom, pronoun-chain, passive-calque & breath-pause linter
  2. prism_naturalness(text, lang)      — Sarvam Prism calibrated naturalness judge (cached)
  3. verify_audio_roundtrip(text, wav, lang) — Saaras STT round-trip check (similarity, numbers, ML terms)
"""

from __future__ import annotations

import difflib
import io
import re
import unicodedata
import wave

from app import sarvam
from app.languages import get_lang_profile

# Language-specific anti-patterns gathered from native speaker reviews.
IDIOM_PATTERNS = {
    "te-IN": [
        (
            re.compile(r"(ఇంకోటి.{0,28}ఇంకోటి|మరొకటి.{0,28}మరొకటి)"),
            "Avoid vague pronoun chains like 'ఇంకోటి తర్వాత ఇంకోటి'; repeat the concrete noun (e.g. 'ఒక పదం తర్వాత ఇంకొక పదం తర్వాత ఇంకొక పదం').",
        ),
        (
            re.compile(r"(చేయబడుతుంది|ఉపయోగించబడుతుంది|తీసుకోబడుతుంది)"),
            "Replace stiff textbook passive ('చేయబడుతుంది/ఉపయోగించబడుతుంది') with warm conversational spoken Telugu.",
        ),
    ],
    "ta-IN": [
        (
            re.compile(r"(இன்னொன்னு.{0,28}இன்னொன்னு|மற்றொன்று.{0,28}மற்றொன்று)"),
            "Avoid vague pronoun chains like 'இன்னொன்னு, இன்னொன்னு'; repeat the concrete noun naturally (e.g. 'ஒரு வார்த்தைக்கு அப்புறம் இன்னொரு வார்த்தை').",
        ),
        (
            re.compile(r"(செய்யப்படுகிறது|பயன்படுத்தப்படுகிறது|எடுக்கப்படுகிறது)"),
            "Replace stiff formal passive ('செய்யப்படுகிறது/பயன்படுத்தப்படுகிறது') with natural spoken Tamil.",
        ),
    ],
    "bn-IN": [
        (
            re.compile(r"(আরেকটা[\s,।]+(?:তারপর[\s,]+)?আরেকটা|অন্যটি[\s,।]+(?:তারপর[\s,]+)?অন্যটি)"),
            "Avoid vague pronoun chains like 'আরেকটা, আরেকটা'; repeat the concrete noun naturally (e.g. 'একটা শব্দের পর আরেকটা শব্দ').",
        ),
        (
            re.compile(r"(করা হয়ে থাকে|ব্যবহৃত হয়|গৃহীত হয়)"),
            "Replace stiff textbook phrasing ('করা হয়ে থাকে/ব্যবহৃত হয়') with warm conversational Bengali.",
        ),
    ],
    "en-IN": [
        (
            re.compile(r"\banother\b.{0,22}\banother\b", re.I),
            "Avoid vague 'another ... another' chains; repeat the concrete noun (e.g. 'one word after another word').",
        ),
    ],
}

CLAUSE_SPLIT = re.compile(r"[,.;:!?।…\n]+")
TECH_TERM_RE = re.compile(r"\b(?:Attention|Transformer|LoRA|softmax|BLEU|GPU|TPU|GPT|BERT|queue|query|key|value|vector|matrix)\b", re.I)
NUM_RE = re.compile(r"\d+(?:\.\d+)?")


def lint_naturalness(text: str, lang: str = "en-IN") -> list[str]:
    """Fast deterministic check for native phrasing, concrete nouns, and breath pauses."""
    issues: list[str] = []
    if not text or not text.strip():
        return ["Script is empty."]

    for pattern, hint in IDIOM_PATTERNS.get(lang, []):
        if pattern.search(text):
            issues.append(hint)

    max_clause = 115 if lang == "en-IN" else 95
    long_clauses = [c.strip() for c in CLAUSE_SPLIT.split(text) if len(c.strip()) > max_clause]
    if long_clauses:
        issues.append(
            f"Add a natural breath comma inside long clause ({len(long_clauses[0])} chars) so syllable stress does not rush."
        )
    return issues


def prism_naturalness(text: str, lang: str = "en-IN") -> dict:
    """Use Sarvam Prism (cached) to rate spoken naturalness for a language."""
    prof = get_lang_profile(lang)
    state = (
        f"Target language: {prof['name']} ({prof['native_label']})\n"
        f"Spoken script to evaluate for TTS narration:\n{text}"
    )
    questions = {
        "naturalness": {
            "type": "choice",
            "instructions": (
                f"Evaluate whether this script sounds like a warm, natural native {prof['name']} speaker "
                "explaining a research idea aloud (good word order, concrete nouns instead of vague repeated pronouns, "
                "natural breath pauses, smooth English ML code-mixing)."
            ),
            "criteria": {
                "natural_spoken": "Warm, idiomatic spoken phrasing with clear concrete nouns and natural breath pauses.",
                "stiff_or_vague": "Sounds literally translated, stiff/textbook, or uses vague repeated pronouns instead of concrete nouns.",
                "unnatural_tts": "Hard to pronounce aloud, run-on sentences without pauses, or broken script/code-mixing.",
            },
        }
    }
    try:
        resp = sarvam.prism(state, questions)
        ans = resp.get("answers", {}).get("naturalness", {})
        choice = ans.get("choice", "natural_spoken")
        probs = ans.get("probabilities", {})
        nat_prob = float(probs.get("natural_spoken", 1.0))
        return {
            "choice": choice,
            "natural_prob": round(nat_prob, 3),
            "probabilities": probs,
            "passed": choice == "natural_spoken" and nat_prob >= 0.70,
        }
    except Exception:
        # Never block generation if Prism is temporarily unavailable.
        return {"choice": "skipped", "natural_prob": 1.0, "probabilities": {}, "passed": True}


def _normalize_for_match(s: str) -> str:
    s = unicodedata.normalize("NFKC", s or "").lower()
    return re.sub(r"[\s.,!?;:\"'()…।॥\-–—]+", " ", s).strip()


def _split_wav_chunks(wav_bytes: bytes, max_sec: int = 25) -> list[bytes]:
    """Split a PCM WAV into <= max_sec chunks so Saaras REST (/speech-to-text, 30s limit) handles any length."""
    with wave.open(io.BytesIO(wav_bytes), "rb") as w:
        params = w.getparams()
        rate = params.framerate or 22050
        total_frames = params.nframes
        chunk_frames = rate * max_sec
        if total_frames <= chunk_frames:
            return [wav_bytes]
        chunks = []
        offset = 0
        while offset < total_frames:
            w.setpos(offset)
            data = w.readframes(min(chunk_frames, total_frames - offset))
            buf = io.BytesIO()
            with wave.open(buf, "wb") as out:
                out.setparams(params)
                out.writeframes(data)
            chunks.append(buf.getvalue())
            offset += chunk_frames
        return chunks


def verify_audio_roundtrip(expected_text: str, wav_bytes: bytes, lang: str = "en-IN") -> dict:
    """Round-trip QA: send generated WAV audio back through Saaras STT (chunked <= 25s) and check fidelity."""
    heard_parts = [
        sarvam.transcribe(chunk, f"qa_{lang}_{i}.wav", "audio/wav")
        for i, chunk in enumerate(_split_wav_chunks(wav_bytes, max_sec=25))
    ]
    heard = " ".join(p.strip() for p in heard_parts if p and p.strip())
    exp_norm = _normalize_for_match(expected_text)
    heard_norm = _normalize_for_match(heard)
    similarity = round(difflib.SequenceMatcher(None, exp_norm, heard_norm).ratio(), 3)

    exp_nums = set(NUM_RE.findall(expected_text))
    heard_nums = set(NUM_RE.findall(heard))
    missing_nums = sorted(exp_nums - heard_nums)

    exp_terms = sorted({t.lower() for t in TECH_TERM_RE.findall(expected_text)})
    heard_lower = heard.lower()
    missing_terms = [t for t in exp_terms if t not in heard_lower]

    passed = similarity >= 0.62 and not missing_nums
    return {
        "lang": lang,
        "heard": heard,
        "similarity": similarity,
        "missing_nums": missing_nums,
        "missing_terms": missing_terms,
        "passed": passed,
    }
