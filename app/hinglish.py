"""Checks a line against docs/hinglish-style.md before it is sent to TTS.

problems(text) returns a list of human-readable problems; empty means the line is fine.
"""

import re

# Common Hindi words written in Roman letters. Words that are also English
# (to, do, are, main, par, hum) are left out to avoid false alarms.
ROMAN_HINDI = set("""
hai hain ho tha thi the_ kya kyun kyon nahi nahin nai yeh ye woh wo aur toh bhi kuch mein
yaar arre arey accha achha acha haan ji bas ek bahut bohot samjha samjhe samjho dekho suno
ruko chalo matlab jugaad kar karo karna raha rahi rahe liya diya gaya gayi hua wala wali abhi
phir sab apna mera meri tera teri tum aap ka ki ke se ko theek thik bilkul sach ekdum lekin
kyunki agar jab tab yahan wahan kaise kaisa kitna socho batao likh likha
""".replace("the_", "").split())

# Acronyms that may stay in capitals.
ACRONYMS = {"BLEU", "GPU", "GPUS", "TPU", "RNN", "CNN", "LSTM", "NLP", "API", "SOTA", "FLOPS", "WMT", "AI", "ML", "OK"}

DEVANAGARI = re.compile(r"[ऀ-ॿ]")
WORD = re.compile(r"[A-Za-z']+")
# Expressive-voice tags are instructions, not spoken words.
TAG = re.compile(r"</?(happy|sad|angry|fear|confused|lust|whisper|shout)>|\[(LAUGH|CRY|SIGH|COUGH)\]")


def strip_tags(text):
    return re.sub(r"\s{2,}", " ", TAG.sub(" ", text)).strip()


def problems(text):
    found = []
    if re.search(r"</?[a-z]+>|\[[A-Z/]+\]", TAG.sub("", text)):
        found.append("Unknown tag: only the 8 emotion and 4 sound tags are allowed, sound tags never closed")
    text = strip_tags(text)
    roman = [w for w in WORD.findall(text) if w.lower() in ROMAN_HINDI]
    if roman:
        found.append(f"Hindi in Roman letters, write in Devanagari: {', '.join(roman)}")
    caps = [w for w in WORD.findall(text) if len(w) >= 3 and w.isupper() and w not in ACRONYMS]
    if caps:
        found.append(f"ALL CAPS may be spelled out letter by letter: {', '.join(caps)}")
    for sentence in re.findall(r"[^.!?।]+[.!?।]", text):
        last = re.findall(r"[A-Za-z]+|[ऀ-ॿ]+", sentence)
        if not last:
            continue
        hindi_end = bool(DEVANAGARI.match(last[-1]))
        if hindi_end and sentence.rstrip().endswith("."):
            found.append(f"Hindi sentence should end with । not '.': {sentence.strip()}")
        if not hindi_end and sentence.rstrip().endswith("।"):
            found.append(f"English sentence should end with '.', not ।: {sentence.strip()}")
    return found


if __name__ == "__main__":
    import sys
    for line in sys.argv[1:]:
        print(line, "->", problems(line) or "ok")
