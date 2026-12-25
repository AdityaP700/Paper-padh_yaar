"""Stage 3, script: rewrite each chunk as speech, with a suggested mood and difficulty.

    python -m app.pipeline.script attention            # all chunks
    python -m app.pipeline.script attention --only c003 c024

Reads chunks.json, writes script.json. Every script passes app/speakable.py or is flagged.
"""

import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor

from app.config import ROOT, env, paper_dir
from app.sarvam import chat
from app.speakable import problems

PROMPT_VERSION = 6
MOODS = json.loads((ROOT / "moods.json").read_text(encoding="utf-8"))

SYSTEM = """You are a friend reading a research paper aloud to a blind student, explaining it simply.
Everything you write will be spoken by a text-to-speech voice. The listener cannot see anything.

How to write:
- Simple spoken English, short sentences, like talking to a friend. The explanation is in English.
- Hindi is only seasoning: at most three Hindi words in the whole chunk, used as a reaction or filler
  at the start of a sentence and followed by a comma, for example "देखो, this part matters." or
  "मतलब, the model reads everything at once." Never write whole sentences in Hindi.
  Write every Hindi word in Devanagari, never in Roman letters. Keep all technical words in English.
- Vary how chunks begin. Most chunks need no Hindi word at the start, and never start two chunks
  in a row the same way.
- The authors are "they". You are not an author, so never say "we" or "our" for their work.
- Put commas where a speaker would pause. A comma after "So", after a filler, between clauses.
- End a sentence with । only when its last word is Hindi. Otherwise use . ? or !
- The voice is {gender}. If you use a Hindi verb about yourself, match that gender.
- No symbols at all. Say maths in words and say its structure: "softmax of, Q times K transpose,
  divided by the square root of d k, and all of that times V". Say Greek letters by name.
  Never write = + * / ^ _ % < > [ ] {{ }} | # or any maths symbol.
- No citations, no reference numbers, no author-year brackets, no links, no "et al".
- No ALL CAPS words except real acronyms such as BLEU or GPU.
- Never invent facts that are not in the text. You may add one small example to explain, but start
  it with "Here is my example:", and only if you are certain it is technically correct. A wrong
  example is worse than none. If the text is unclear or looks broken, say so honestly.
- Numbers exactly as the paper prints them, digits are fine (28.4 BLEU), and in the same order as
  the paper gives them: for a table, row by row from the top, left to right in a row. Say every
  number together with what it belongs to, such as the model name of its row. Pick only the few
  numbers that matter; a bare list of numbers is useless to a listener.
- Keep it under 1,800 characters. Shorter is better if the idea is small.

Pick a mood for this moment from this list (id: when to use it):
{moods}

How hard is this part for a first-year student hearing it, not reading it? Use the full scale:
1 = plain story, no new terms. 2 = a few technical words. 3 = a new mechanism to picture.
4 = an equation with several parts, or dense numbers to hold in your head. 5 = heavy maths or a
derivation most students would need to hear twice.
hard_part names the idea from the paper that makes it hard, such as "scaling by the square root
of d k" or "sine and cosine position codes". Never describe your own task.

Reply with one JSON object and nothing else:
{{"script": "...", "mood": "<mood id>", "level": <1 to 5, how hard this part is>,
  "hard_part": "<3 to 8 words naming the hard idea, or empty if level is 1 or 2>", "skip": <true only if this chunk has
  nothing worth saying aloud, such as a bare affiliation line>}}"""

KIND_HELP = {
    "title": "This is the paper's title. Welcome the listener and say the title.",
    "authors": "This is the author list. Say how many authors and where they work, in one or two "
               "sentences. Do not read email addresses.",
    "paragraph": "Explain this paragraph simply.",
    "footnote": "This is a footnote. Say it briefly, as a side note. If it only says where someone "
                "worked, or is otherwise not useful to a listener, set skip to true.",
    "equation": "This is an equation from the paper, in LaTeX. Say what it means and then say the "
                "equation itself in words, following its structure. The text before it is given "
                "for context.",
    "table": "This is a table, in HTML. Say what it compares, then the most important numbers "
             "exactly as printed, such as the best result and the one it beats. Do not read every "
             "cell. Only use numbers that are in the table.",
    "figure": "This is a figure. You get its caption and a description written by an image model, "
              "not by the authors. Say clearly that this is a description of the figure, then explain "
              "what it shows.",
    "chart": "This is a chart. You get its caption and data read from the image by a model. Say "
             "clearly that this is a description of the chart, say what it shows in general, and do "
             "not read out long lists of words or numbers.",
}


def source_text(c):
    return " ".join(str(c.get(k) or "") for k in ("text", "html", "latex", "context", "caption",
                                                    "description", "data", "number", "section"))


def user_message(c, title):
    parts = [f"Paper: {title}", f"Section: {c['section']}", KIND_HELP[c["kind"]]]
    if c["kind"] == "equation":
        parts += [f"Context before the equation: {c.get('context', '')}", f"Equation: {c['latex']}"]
        if c.get("number"):
            parts.append(f"It is equation number {c['number']}.")
    elif c["kind"] == "table":
        parts += [f"Caption: {c.get('caption', '')}", f"Table HTML: {c['html']}"]
    elif c["kind"] == "figure":
        parts += [f"Caption: {c.get('caption', '')}", f"Description: {c['description']}"]
    elif c["kind"] == "chart":
        parts += [f"Caption: {c.get('caption') or '(no caption)'}", f"Data: {c['data'][:1500]}"]
    else:
        parts.append(f"Text: {c['text']}")
    return "\n\n".join(parts)


def parse_reply(text):
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("no JSON object in reply")
    return json.loads(m.group(0))


def write_one(c, title, gender):
    system = SYSTEM.format(gender=gender, moods="\n".join(f"- {m['id']}: {m['when']}" for m in MOODS))
    messages = [{"role": "system", "content": system},
                {"role": "user", "content": user_message(c, title)}]
    result, issues = None, []
    for attempt in (1, 2, 3):
        try:
            try:
                reply = chat(messages, cache_tag=f"v{PROMPT_VERSION}")
            except RuntimeError:  # reasoning used up the token budget: think less, then not at all
                try:
                    reply = chat(messages, reasoning_effort="low", cache_tag=f"v{PROMPT_VERSION}")
                except RuntimeError:
                    # sarvam-105b may still reason with effort None, so give it room instead
                    reply = chat(messages, reasoning_effort="low", max_tokens=16000,
                                 cache_tag=f"v{PROMPT_VERSION}")
            result = parse_reply(reply)
        except (ValueError, json.JSONDecodeError, RuntimeError) as e:
            issues = [f"No usable reply: {e}"]
            result = None
        else:
            if result.get("skip"):
                issues = []
                break
            issues = problems(result.get("script", ""), source_text(c))
            if not issues:
                break
        if attempt < 3:  # retry, telling the model exactly what was wrong
            messages = messages + [
                {"role": "assistant", "content": json.dumps(result, ensure_ascii=False) if result else "(invalid)"},
                {"role": "user", "content": "Fix these problems and reply with the corrected JSON only:\n- "
                                            + "\n- ".join(issues)}]
    result = result or {"script": "", "mood": "confused", "level": 3, "hard_part": "", "skip": False}
    return {"id": c["id"], "kind": c["kind"], "section": c["section"],
            "script": re.sub(r"\s+।", "।", result.get("script", "")).strip(), "mood_suggested": result.get("mood"),
            "level": result.get("level"), "hard_part": result.get("hard_part", ""),
            "skip": bool(result.get("skip")), "problems": issues, "attempts": attempt}


def script(paper_id, only=None, workers=4):
    out = paper_dir(paper_id)
    data = json.loads((out / "chunks.json").read_text(encoding="utf-8"))
    chunks = data["chunks"]
    todo = [c for c in chunks if not only or c["id"] in only]
    gender = env("VOICE_GENDER", "female")
    with ThreadPoolExecutor(workers) as pool:
        results = list(pool.map(lambda c: write_one(c, data["title"], gender), todo))

    path = out / "script.json"
    old = {r["id"]: r for r in json.loads(path.read_text(encoding="utf-8"))["scripts"]} if path.exists() else {}
    old.update({r["id"]: r for r in results})
    ordered = [old[c["id"]] for c in chunks if c["id"] in old]
    path.write_text(json.dumps({"paper_id": paper_id, "scripts": ordered}, ensure_ascii=False, indent=1),
                    encoding="utf-8")

    flagged = [r for r in results if r["problems"]]
    longest = max((len(r["script"]) for r in results), default=0)
    print(f"{len(results)} scripts written, {sum(r['skip'] for r in results)} skipped, "
          f"{len(flagged)} flagged, longest {longest} chars.")
    for r in flagged:
        print(f"  {r['id']}: {r['problems']}")
    return ordered


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("paper_id")
    ap.add_argument("--only", nargs="*")
    a = ap.parse_args()
    script(a.paper_id, a.only)
