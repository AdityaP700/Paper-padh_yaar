"""Is a script ready to be spoken? Returns a list of problems; empty means yes.

Rules: no symbols, no citations, no links, under the TTS limit, no numbers that are not in the
source, and docs/hinglish-style.md.
"""

import re
import unicodedata

from app.hinglish import problems as hinglish_problems
from app.languages import SCRIPT_REGEX

MAX_CHARS = 2500  # one TTS REST request

# Plain punctuation a voice reads naturally. Everything else outside letters, digits and
# the target language's native script is a symbol that must be said in words.
ALLOWED = set(" \n.,!?'\"-:;()…।॥’‘“”—–")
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


def numbers_out_of_order(text, source):
    """Numbers the script says in a different order from the source. Each number is looked for
    after the previous one; finding it only earlier means the order was swapped. Saying a number
    again later (a recap) is allowed."""
    source = unicodedata.normalize("NFKC", source).replace(",", "")
    text = re.sub(r"(\d+) point (\d+)", r"\1.\2", text).replace(",", "")
    spots = [(m.group(0), m.start()) for m in NUMBER.finditer(source)]
    pos, said, swapped = -1, [], []
    for n in NUMBER.findall(text):
        where = [p for v, p in spots if v == n]
        if not where:
            continue  # numbers_not_in reports these
        after = [p for p in where if p > pos]
        if after:
            pos = after[0]
        elif n not in said and said:
            swapped.append(f"{n} after {said[-1]}")
        said.append(n)
    if swapped:
        swapped.append("present rows from top to bottom as in the paper, and always pair each number with its model and metric")
    return swapped


def problems(text, source=None, lang="en-IN"):
    found = []
    if not text.strip():
        return ["Script is empty"]
    if len(text) > MAX_CHARS:
        found.append(f"Too long: {len(text)} characters, limit {MAX_CHARS}")
    script_re = SCRIPT_REGEX.get(lang, DEVANAGARI)
    symbols = sorted({c for c in text if not (c.isascii() and c.isalnum()) and c not in ALLOWED
                      and not script_re.match(c)})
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
        swapped = numbers_out_of_order(text, source)
        if swapped:
            found.append(f"Say numbers in the same order as the paper. Out of order: {', '.join(swapped)}")
    if lang in ("en-IN", "hi-IN"):
        found += hinglish_problems(text)
    elif not script_re.search(text):
        found.append(f"Expected native script characters for {lang}")
    return found
