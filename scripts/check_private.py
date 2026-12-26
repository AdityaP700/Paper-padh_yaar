"""Run before making the repo public. Looks for the values in .env inside the whole git history
and in the files git would add. Prints only the names of the settings, never their values.

    python scripts/check_private.py
"""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = {"sarvam", "gemini", "grok", "sarvam-105b", "bulbul:v4-flash", "bulbul:v3", "en-in", "hi-in", "aparna_en_companion", "gemini-3.1-flash-lite"}


def git(*args):
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True)
    if r.returncode:
        sys.exit("git failed: " + r.stderr.decode("utf-8", "replace"))
    return r.stdout


secrets = {}
for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
    if "=" in line and not line.strip().startswith("#"):
        k, v = (x.strip().strip("\"'") for x in line.split("=", 1))
        if len(v) >= 5 and v.lower() not in PUBLIC:
            secrets[k] = v.encode()

found = set()
names = git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split(b"\0")
for n in filter(None, names):
    p = ROOT / n.decode("utf-8")
    if p.is_file():
        data = p.read_bytes().lower()
        found |= {f"{k} is in the file {n.decode('utf-8')}" for k, v in secrets.items() if v.lower() in data}
history = (git("log", "--all", "--format=%an %ae %s %b") + git("log", "--all", "-p", "--text", "--no-color")).lower()
found |= {f"{k} is in the git history" for k, v in secrets.items() if v.lower() in history}

print("Checked: " + ", ".join(secrets))
if found:
    print("STOP. Do not make the repo public:\n  " + "\n  ".join(sorted(found)))
    sys.exit(1)
print("Clean: none of these values are in the files or the history.")
