"""Paths and settings. Values come from .env, which is never committed."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CACHE = DATA / "_cache"


def _load_env():
    path = ROOT / ".env"
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


_load_env()


def env(name, default=None):
    return os.environ.get(name) or default


def sarvam_key():
    key = env("SARVAM_API_KEY")
    if not key:
        raise SystemExit("SARVAM_API_KEY is not set. Copy .env.example to .env and add your key.")
    return key


def paper_dir(paper_id):
    d = DATA / paper_id
    d.mkdir(parents=True, exist_ok=True)
    return d
