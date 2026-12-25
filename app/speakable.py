"""Is a script ready to be spoken? Returns a list of problems; empty means yes.

Rules: no symbols, no citations, no links, under the TTS limit, no numbers that are not in the
source, and docs/hinglish-style.md.
"""

import re
import unicodedata

from app.hinglish import problems as hinglish_problems

MAX_CHARS = 2500  # one TTS REST request

# Plain punctuation a voice reads naturally. Everything else outside letters, digits and
# Devanagari is a symbol that must be said in words.
ALLOWED = set(" \n.,!?'\"-:;()…।’‘“”—–")
DEVANAGARI = re.compile(r"[ऀ-ॿ]")
CITATION = re.compile(r"\[\s*\d+(?:\s*[,–-]\s*\d+)*\s*\]|\bet al\b|\(\s*(?:19|20)\d{2}\s*\)")
LINK = re.compile(r"https?://|www\.|\.com\b|\.org\b|github", re.I)


NUMBER = re.compile(r"\d+(?:\.\d+)?")


def numbers_not_in(text, source):
    """Numbers in the script that do not appear anywhere in the chunk's source text."""
    source = unicodedata.normalize("NFKC", source)  # subscript digits such as β₁ count as 1
    have = set(NUMBER.findall(source.replace(",", "")))
    text = re.sub(r"(\d+) point (\d+)", r"\1.\2", text)  # "41 point 0" is 41.0
    return [n for n in NUMBER.findall(text.replace(",", "")) if n not in have]


def problems(text, source=None):
    found = []
    if not text.strip():
        return ["Script is empty"]
    if len(text) > MAX_CHARS:
        found.append(f"Too long: {len(text)} characters, limit {MAX_CHARS}")
    symbols = sorted({c for c in text if not (c.isascii() and c.isalnum()) and c not in ALLOWED
                      and not DEVANAGARI.match(c)})
    if symbols:
        found.append(f"Symbols must be said in words: {' '.join(symbols)}")
    cites = CITATION.findall(text)
    if cites:
        found.append(f"Citations must be removed: {', '.join(cites)}")
    if LINK.search(text):
        found.append("Links must not be read out")
    if source is not None:
        extra = numbers_not_in(text, source)
        if extra:
            found.append(f"Numbers not in this part of the paper, remove them or use only numbers "
                         f"from the text: {', '.join(extra)}")
    found += hinglish_problems(text)
    return found
