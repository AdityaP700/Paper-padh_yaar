"""Language profiles, native Pro voices, prosody/syllable-stress tuning, and region detection.

Supports:
  - en-IN: Hinglish (Indian English + light Devanagari Hindi)
  - ta-IN: Tamil (தமிழ்)
  - bn-IN: Bengali (বাংলা)
  - te-IN: Telugu (తెలుగు)
"""

from __future__ import annotations

import re

SUPPORTED_READ_LANGS = ("en-IN", "ta-IN", "bn-IN", "te-IN")

# Unicode blocks allowed per language (in addition to ASCII letters/digits and plain punctuation).
SCRIPT_REGEX = {
    "en-IN": re.compile(r"[\u0900-\u097F]"),  # Devanagari
    "hi-IN": re.compile(r"[\u0900-\u097F]"),  # Devanagari
    "ta-IN": re.compile(r"[\u0B80-\u0BFF]"),  # Tamil
    "bn-IN": re.compile(r"[\u0980-\u09FF]"),  # Bengali
    "te-IN": re.compile(r"[\u0C00-\u0C7F]"),  # Telugu
}

LANG_PROFILES = {
    "en-IN": {
        "code": "en-IN",
        "name": "Hinglish",
        "native_label": "Hinglish",
        "speaker": "aparna_en_companion",
        "fallback_speaker": "aparna_en_companion",
        "openers": {
            "pakka": "ये पक्का है, they measured this.",
            "lagta_hai": "उन्हें लगता है, they suspect…",
            "proof_kahan": "रुको, proof कहाँ है? …",
        },
        # (pace, pitch, loudness, emotion_tag) tuned for expressive clarity
        "prosody": {
            "pakka":     {"pace": 1.02, "pitch":  0.03, "loudness": 1.05, "tag": "<happy>"},
            "lagta_hai": {"pace": 0.90, "pitch": -0.04, "loudness": 0.98, "tag": "<confused>"},
            "proof_kahan": {"pace": 0.84, "pitch": -0.10, "loudness": 0.95, "tag": ""},
            "default":   {"pace": 0.98, "pitch":  0.00, "loudness": 1.00, "tag": ""},
        },
        "style_rules": (
            "Write natural conversational Indian English with light Hindi in Devanagari (never Romanised Hindi). "
            "Use vivid, idiomatic everyday phrasing instead of stiff translations. "
            "For step-by-step sequences, repeat the concrete noun naturally (e.g., 'one word after another word') "
            "instead of vague pronoun chains ('one, then another, then another'). "
            "Use short punchy clauses, commas for natural pauses, and keep technical ML terms in English."
        ),
    },
    "ta-IN": {
        "code": "ta-IN",
        "name": "Tamil",
        "native_label": "தமிழ்",
        "speaker": "gokul_ta_narration",
        "fallback_speaker": "aparna_en_companion",
        "openers": {
            "pakka": "இது நிச்சயம், they measured this.",
            "lagta_hai": "அவர்கள் சந்தேகிக்கிறார்கள், they suspect…",
            "proof_kahan": "நில்லுங்கள், proof எங்கே? …",
        },
        # Tamil is agglutinative with long vowel contrasts (குறில்/நெடில்); calmer pace
        # lets syllable stress and compound endings land clearly without rushing.
        "prosody": {
            "pakka":     {"pace": 0.92, "pitch":  0.04, "loudness": 1.05, "tag": "<happy>"},
            "lagta_hai": {"pace": 0.85, "pitch": -0.04, "loudness": 0.98, "tag": "<confused>"},
            "proof_kahan": {"pace": 0.79, "pitch": -0.10, "loudness": 0.95, "tag": ""},
            "default":   {"pace": 0.91, "pitch":  0.01, "loudness": 1.00, "tag": ""},
        },
        "style_rules": (
            "Write directly in warm, natural spoken modern Tamil (தமிழ் script) like a friendly college senior — "
            "NOT a stiff textbook translation. Keep ML technical terms (Attention, Transformer, LoRA, softmax, BLEU, GPU) "
            "in English Latin script. "
            "Use natural idiomatic Tamil phrasing and word order (for example: 'ஒரு ticket counter பக்கத்துல பெரிய queue இருக்குன்னு வச்சுக்கோங்க'). "
            "For repeated sequences or step-by-step lists, repeat the concrete noun naturally (e.g., 'ஒரு வார்த்தைக்கு அப்புறம் இன்னொரு வார்த்தை, அதுக்கப்புறம் இன்னொரு வார்த்தை') "
            "instead of vague pronoun shortcuts like 'இன்னொன்னு, இன்னொன்னு'. "
            "Break long agglutinative thoughts into short breath-groups with commas, "
            "and place '...' before a surprising insight so Tamil syllable stress and vowel length sound natural."
        ),
    },
    "bn-IN": {
        "code": "bn-IN",
        "name": "Bengali",
        "native_label": "বাংলা",
        "speaker": "aparna_en_companion",
        "fallback_speaker": "shubh_enhi_companion",
        "openers": {
            "pakka": "এটা পাকা, they measured this.",
            "lagta_hai": "তারা সন্দেহ করছেন, they suspect…",
            "proof_kahan": "দাঁড়ান, proof কোথায়? …",
        },
        # Bengali has melodic, rounded phrasing; calm balanced pace with warm pitch lift preserves cadence.
        "prosody": {
            "pakka":     {"pace": 0.93, "pitch":  0.03, "loudness": 1.04, "tag": "<happy>"},
            "lagta_hai": {"pace": 0.86, "pitch": -0.04, "loudness": 0.98, "tag": "<confused>"},
            "proof_kahan": {"pace": 0.80, "pitch": -0.09, "loudness": 0.95, "tag": ""},
            "default":   {"pace": 0.92, "pitch":  0.01, "loudness": 1.00, "tag": ""},
        },
        "style_rules": (
            "Write directly in warm, natural conversational Bengali (বাংলা script) like a friend explaining over adda — "
            "NOT literal translation. Keep ML technical terms (Attention, Transformer, LoRA, softmax, BLEU, GPU) "
            "in English Latin script. "
            "Use natural idiomatic Bengali phrasing and word order (for example: 'ধরুন একটা ticket counter-এর সামনে বিশাল বড় line দাঁড়িয়ে আছে'). "
            "For repeated sequences or step-by-step lists, repeat the concrete noun naturally (e.g., 'একটা শব্দের পর আরেকটা শব্দ, তার পর আরেকটা শব্দ') "
            "instead of vague pronoun shortcuts like 'আরেকটা, আরেকটা'. "
            "Use short rhythmic sentences, commas for gentle breath pauses, and '...' before key reveals "
            "so Bengali syllable stress and melodic intonation flow naturally."
        ),
    },
    "te-IN": {
        "code": "te-IN",
        "name": "Telugu",
        "native_label": "తెలుగు",
        "speaker": "kavitha_te_narration",
        "fallback_speaker": "aparna_en_companion",
        "openers": {
            "pakka": "ఇది పక్కా, they measured this.",
            "lagta_hai": "వారు అనుమానిస్తున్నారు, they suspect…",
            "proof_kahan": "ఆగండి, proof ఎక్కడ? …",
        },
        # Telugu has rhythmic vowel-ending cadence; slightly calmer pace and crisp commas let
        # postpositions like "దగ్గర" and parallel noun phrases land clearly without slurring.
        "prosody": {
            "pakka":     {"pace": 0.92, "pitch":  0.03, "loudness": 1.05, "tag": "<happy>"},
            "lagta_hai": {"pace": 0.85, "pitch": -0.03, "loudness": 0.98, "tag": "<confused>"},
            "proof_kahan": {"pace": 0.80, "pitch": -0.09, "loudness": 0.95, "tag": ""},
            "default":   {"pace": 0.91, "pitch":  0.01, "loudness": 1.00, "tag": ""},
        },
        "style_rules": (
            "Write directly in warm, natural spoken modern Telugu (తెలుగు script) like a friendly senior explaining a concept — "
            "NOT robotic literal translation. Keep ML technical terms (Attention, Transformer, LoRA, softmax, BLEU, GPU) "
            "in English Latin script. "
            "Use natural idiomatic Telugu phrasing and word order (for example: 'ఒక టికెట్ కౌంటర్ దగ్గర చాలా పొడవైన క్యూ ఉంది అనుకోండి'). "
            "For repeated sequences or step-by-step lists, repeat the concrete noun naturally (e.g., 'ఒక పదం తర్వాత ఇంకొక పదం తర్వాత ఇంకొక పదం') "
            "instead of vague pronoun shortcuts like 'ఇంకోటి తర్వాత ఇంకోటి'. "
            "Use clear short sentences with commas around postpositions and English terms, and '...' before key reveals "
            "so Telugu vowel-ending rhythm and syllable stress sound crisp and natural."
        ),
    },
}

# Indian state / region code & name mapping -> default reading language.
REGION_TO_LANG = {
    # Tamil Nadu & Puducherry
    "TN": "ta-IN",
    "PY": "ta-IN",
    "TAMIL NADU": "ta-IN",
    "PUDUCHERRY": "ta-IN",
    "PONDICHERRY": "ta-IN",
    # West Bengal & Tripura
    "WB": "bn-IN",
    "TR": "bn-IN",
    "WEST BENGAL": "bn-IN",
    "TRIPURA": "bn-IN",
    # Telangana & Andhra Pradesh
    "TG": "te-IN",
    "TS": "te-IN",
    "AP": "te-IN",
    "TELANGANA": "te-IN",
    "ANDHRA PRADESH": "te-IN",
}


def get_lang_profile(lang: str | None) -> dict:
    code = (lang or "en-IN").strip()
    return LANG_PROFILES.get(code, LANG_PROFILES["en-IN"])


def prosody_for(lang: str, certainty_level: str | None = None, calm: bool = False) -> dict:
    """Return clamped TTS prosody settings (pace, pitch, loudness, tag) for a language + certainty."""
    prof = get_lang_profile(lang)
    key = certainty_level if certainty_level in prof["prosody"] else "default"
    base = dict(prof["prosody"][key])
    if calm:
        base["pace"] = min(base["pace"], 0.94)
        base["loudness"] = min(base["loudness"], 0.92)
        if base["tag"] in ("<shout>", "<angry>"):
            base["tag"] = ""
    # Hard safety bounds matching Sarvam TTS limits and AGENTS.md loudness cap (<= 1.5).
    base["pace"] = max(0.5, min(2.0, round(float(base["pace"]), 2)))
    base["pitch"] = max(-0.5, min(0.5, round(float(base["pitch"]), 2)))
    base["loudness"] = max(0.1, min(1.5, round(float(base["loudness"]), 2)))
    return base


def detect_lang_from_region(
    region_code: str = "",
    region_name: str = "",
    accept_language: str = "",
) -> tuple[str, str]:
    """Map region code/name or Accept-Language to (lang_code, source)."""
    for candidate in (region_code, region_name):
        key = candidate.strip().upper()
        if key in REGION_TO_LANG:
            return REGION_TO_LANG[key], "region"

    al = (accept_language or "").lower()
    for prefix, code in (("ta", "ta-IN"), ("bn", "bn-IN"), ("te", "te-IN")):
        if re.search(rf"(?:^|[,\s]){prefix}(?:[-_;,\s]|$)", al):
            return code, "browser"

    return "en-IN", "default"
