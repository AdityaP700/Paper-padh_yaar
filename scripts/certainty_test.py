"""Step 1: Can people hear doubt?

    python scripts/certainty_test.py --dry-run   # validate scripts and print request/char counts
    python scripts/certainty_test.py             # generate 12 cached WAV clips + listening test page

Outputs (all under git-ignored data/certainty_test/):
- clips/<id>.wav      12 clips: 2 claims x 3 levels x 2 versions (A = tone only, B = tone + words)
- manifest.json       clip list, durations, request/char stats (no secrets or private model ids)
- index.html          blind randomized listening test with keyboard controls, A/B matrices, copy button
"""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.config import DATA, env  # noqa: E402
from app.hinglish import problems as hinglish_problems, strip_tags  # noqa: E402
from app.pipeline.speak import clamp, is_expressive_model, wav_seconds  # noqa: E402
from app.sarvam import tts  # noqa: E402
from app.speakable import problems as speakable_problems  # noqa: E402

LEVELS = ("pakka", "lagta_hai", "proof_kahan")

# Delivery settings per level (starting points for Step 1 human test; loudness hard-capped at 1.5)
DELIVERY = {
    "pakka": {
        "tag": "<happy>",
        "pace": 1.12,
        "pitch": 0.05,
        "loudness": 1.1,
        "temperature": 0.6,
        "pause": "",
    },
    "lagta_hai": {
        "tag": "<confused>",
        "pace": 0.86,
        "pitch": -0.05,
        "loudness": 0.95,
        "temperature": 0.7,
        "pause": "... ",
    },
    "proof_kahan": {
        "tag": "",
        "pace": 0.78,
        "pitch": -0.14,
        "loudness": 0.9,
        "temperature": 0.5,
        "pause": "... ",
    },
}

CLAIMS = [
    {
        "id": "bleu",
        "source": "Table 2",
        "true_level": "pakka",
        "neutral": "The big Transformer scored 28.4 BLEU on English to German translation.",
        "b_lines": {
            "pakka": "ये पक्का है, they measured this. The big Transformer scored 28.4 BLEU on English to German translation.",
            "lagta_hai": "उन्हें लगता है, they suspect… the big Transformer scored 28.4 BLEU on English to German translation.",
            "proof_kahan": "रुको, proof कहाँ है? … The big Transformer scored 28.4 BLEU on English to German translation.",
        },
    },
    {
        "id": "softmax",
        "source": "Section 3.2.1",
        "true_level": "lagta_hai",
        "neutral": "Large dot products push softmax into regions with tiny gradients.",
        "b_lines": {
            "pakka": "ये पक्का है, they measured this. Large dot products push softmax into regions with tiny gradients.",
            "lagta_hai": "उन्हें लगता है, they suspect… large dot products push softmax into regions with tiny gradients.",
            "proof_kahan": "रुको, proof कहाँ है? … Large dot products push softmax into regions with tiny gradients.",
        },
    },
]


def build_clips(expressive: bool):
    clips = []
    for claim in CLAIMS:
        for version in ("A", "B"):
            for level in LEVELS:
                d = DELIVERY[level]
                base_text = claim["neutral"] if version == "A" else claim["b_lines"][level]
                if version == "A":
                    spoken_body = f"{d['pause']}{base_text}"
                else:
                    spoken_body = base_text
                text = f"{d['tag']}{spoken_body}" if (expressive and d["tag"]) else spoken_body
                clips.append({
                    "id": f"{claim['id']}_{version}_{level}",
                    "claim_id": claim["id"],
                    "source": claim["source"],
                    "true_level": claim["true_level"],
                    "version": version,
                    "level": level,
                    "text": text,
                    "plain_text": strip_tags(text),
                    "settings": {
                        "pace": clamp("pace", d["pace"]),
                        "pitch": clamp("pitch", d["pitch"]),
                        "loudness": clamp("loudness", d["loudness"]),
                    },
                    "temperature": clamp("temperature", d["temperature"]),
                })
    return clips


def validate_clips(clips):
    errs = []
    for c in clips:
        h_probs = hinglish_problems(c["text"])
        s_probs = speakable_problems(c["plain_text"])
        for p in h_probs + s_probs:
            errs.append(f"{c['id']}: {p}")
    return errs


def render_html(clips_meta):
    data_json = json.dumps(clips_meta, ensure_ascii=False)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Certainty Voice Test — Paper Padh, Yaar</title>
<style>
:root {{ --bg:#fdf9ef; --ink:#09090b; --muted:#55555c; --card:#ffffff; --lime:#d5ee84; --butter:#ffe083; }}
* {{ box-sizing:border-box; }}
body {{ margin:0; background:var(--bg); color:var(--ink); font:16px/1.55 system-ui,-apple-system,sans-serif; }}
main {{ max-width:760px; margin:0 auto; padding:28px 20px 64px; }}
h1 {{ font-size:1.75rem; margin:0 0 8px; letter-spacing:-0.02em; }}
h2 {{ font-size:1.2rem; margin:24px 0 8px; }}
p {{ margin:0 0 12px; }}
.muted {{ color:var(--muted); }}
.card {{ background:var(--card); border:1.5px solid var(--ink); border-radius:16px; padding:22px; margin:18px 0; }}
.row {{ display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin-top:14px; }}
button {{ font:600 0.95rem/1.2 system-ui,sans-serif; color:var(--ink); background:#fff; border:1.5px solid var(--ink); border-radius:10px; padding:11px 16px; min-height:44px; cursor:pointer; }}
button.primary {{ background:var(--ink); color:var(--bg); }}
button:disabled {{ opacity:0.4; cursor:not-allowed; }}
:focus-visible {{ outline:3px solid var(--ink); outline-offset:4px; }}
table {{ width:100%; border-collapse:collapse; margin:10px 0 18px; background:#fff; }}
th, td {{ border:1px solid #09090b33; padding:8px 10px; text-align:left; font-variant-numeric:tabular-nums; }}
th {{ background:#09090b0d; }}
.diag {{ background:var(--lime); font-weight:700; }}
.hidden {{ display:none !important; }}
.kbd {{ display:inline-block; padding:1px 6px; border:1px solid #09090b55; border-radius:5px; font:600 0.82rem ui-monospace,monospace; margin-right:6px; }}
</style>
</head>
<body>
<main>
  <h1>Can people hear doubt?</h1>
  <p class="muted">Listen to each clip and pick how sure the voice sounds. Order is randomized and the intended level is hidden. Never auto-plays.</p>
  <p class="muted"><span class="kbd">Space</span> Play / pause &nbsp; <span class="kbd">R</span> Replay &nbsp; <span class="kbd">1</span> Pakka &nbsp; <span class="kbd">2</span> Lagta hai &nbsp; <span class="kbd">3</span> Proof kahan</p>

  <section id="test-card" class="card" aria-label="Blind listening test">
    <p id="progress" class="muted"></p>
    <div class="row">
      <button id="play-btn" class="primary" type="button">Play clip</button>
      <button id="replay-btn" type="button">Replay</button>
      <span id="audio-state" class="muted" role="status" aria-live="polite"></span>
    </div>
    <p style="margin-top:18px;font-weight:600;">Pakka ya kachcha? How sure did that sound?</p>
    <div class="row" role="group" aria-label="Certainty choices">
      <button type="button" data-guess="pakka"><span class="kbd">1</span>Pakka (measured)</button>
      <button type="button" data-guess="lagta_hai"><span class="kbd">2</span>Lagta hai (suspected)</button>
      <button type="button" data-guess="proof_kahan"><span class="kbd">3</span>Proof kahan (unsupported)</button>
    </div>
  </section>

  <section id="results" class="card hidden" aria-label="Test results">
    <h2>Results (intended row vs guessed column)</h2>
    <p id="summary" style="font-weight:600;"></p>
    <div id="tables"></div>
    <div class="row">
      <button id="copy-btn" class="primary" type="button">Copy results</button>
      <button id="restart-btn" type="button">Run again (new random order)</button>
      <span id="copy-status" class="muted" role="status" aria-live="polite"></span>
    </div>
  </section>
</main>

<script>
const CLIPS = {data_json};
const LEVELS = ["pakka", "lagta_hai", "proof_kahan"];
const LABELS = {{ pakka: "Pakka", lagta_hai: "Lagta hai", proof_kahan: "Proof kahan" }};

function shuffle(arr) {{
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {{
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }}
  return a;
}}

// Pure scorer exposed on window for deterministic verification.
function scoreGuesses(answers) {{
  const make = () => ({{
    total: 0,
    correct: 0,
    matrix: Object.fromEntries(LEVELS.map(r => [r, Object.fromEntries(LEVELS.map(c => [c, 0]))])),
    perLevel: Object.fromEntries(LEVELS.map(l => [l, {{ total: 0, correct: 0 }}])),
  }});
  const out = {{ A: make(), B: make() }};
  for (const a of answers) {{
    const bucket = out[a.version];
    if (!bucket || !bucket.matrix[a.intended] || !(a.guessed in bucket.matrix[a.intended])) continue;
    bucket.total += 1;
    bucket.perLevel[a.intended].total += 1;
    bucket.matrix[a.intended][a.guessed] += 1;
    if (a.intended === a.guessed) {{
      bucket.correct += 1;
      bucket.perLevel[a.intended].correct += 1;
    }}
  }}
  return out;
}}
window.scoreGuesses = scoreGuesses;

let order = [];
let idx = 0;
let answers = [];
let audio = null;

const $ = id => document.getElementById(id);

function stopAudio() {{
  if (audio) {{
    audio.pause();
    audio = null;
  }}
  $("play-btn").textContent = "Play clip";
  $("audio-state").textContent = "";
}}

function startSession() {{
  stopAudio();
  order = shuffle(CLIPS);
  idx = 0;
  answers = [];
  $("test-card").classList.remove("hidden");
  $("results").classList.add("hidden");
  $("copy-status").textContent = "";
  renderStep();
}}

function renderStep() {{
  stopAudio();
  if (idx >= order.length) {{
    showResults();
    return;
  }}
  $("progress").textContent = `Clip ${{idx + 1}} of ${{order.length}}`;
}}

function playCurrent(restart = false) {{
  if (idx >= order.length) return;
  const clip = order[idx];
  if (audio && !restart) {{
    if (audio.paused) {{
      audio.play().then(() => {{
        $("play-btn").textContent = "Pause";
        $("audio-state").textContent = "Playing…";
      }});
    }} else {{
      audio.pause();
      $("play-btn").textContent = "Play clip";
      $("audio-state").textContent = "Paused";
    }}
    return;
  }}
  stopAudio();
  audio = new Audio(clip.file);
  audio.onended = () => {{
    $("play-btn").textContent = "Play clip";
    $("audio-state").textContent = "Finished. Choose 1, 2, or 3.";
  }};
  audio.onerror = () => {{
    $("audio-state").textContent = "Audio failed to load.";
  }};
  audio.play().then(() => {{
    $("play-btn").textContent = "Pause";
    $("audio-state").textContent = "Playing…";
  }}).catch(() => {{
    $("audio-state").textContent = "Press Play clip to start.";
  }});
}}

function submitGuess(guessed) {{
  if (idx >= order.length) return;
  const clip = order[idx];
  answers.push({{ id: clip.id, claim_id: clip.claim_id, version: clip.version, intended: clip.level, guessed }});
  idx += 1;
  renderStep();
}}

function renderMatrixHtml(title, stats) {{
  const head = LEVELS.map(l => `<th>Guessed: ${{LABELS[l]}}</th>`).join("");
  const rows = LEVELS.map(r => {{
    const cells = LEVELS.map(c => `<td class="${{r === c ? "diag" : ""}}">${{stats.matrix[r][c]}}</td>`).join("");
    const pl = stats.perLevel[r];
    return `<tr><th>Intended: ${{LABELS[r]}}</th>${{cells}}<td>${{pl.correct}} / ${{pl.total}}</td></tr>`;
  }}).join("");
  return `<h3>${{title}} — ${{stats.correct}} / ${{stats.total}} right</h3>
  <table><thead><tr><th>Intended \\\\ Guessed</th>${{head}}<th>Row accuracy</th></tr></thead><tbody>${{rows}}</tbody></table>`;
}}

function formatCopyText(scored) {{
  const lines = ["# Certainty voice test results", ""];
  for (const v of ["A", "B"]) {{
    const s = scored[v];
    lines.push(`## Version ${{v}} (${{v === "A" ? "tone only" : "tone + words"}}): ${{s.correct}}/${{s.total}}`);
    lines.push("| Intended \\\\ Guessed | pakka | lagta_hai | proof_kahan | Row |");
    lines.push("|---|---|---|---|---|");
    for (const r of LEVELS) {{
      const m = s.matrix[r];
      const pl = s.perLevel[r];
      lines.push(`| ${{r}} | ${{m.pakka}} | ${{m.lagta_hai}} | ${{m.proof_kahan}} | ${{pl.correct}}/${{pl.total}} |`);
    }}
    lines.push("");
  }}
  return lines.join("\\n");
}}

function showResults() {{
  stopAudio();
  const scored = scoreGuesses(answers);
  $("test-card").classList.add("hidden");
  $("results").classList.remove("hidden");
  $("summary").textContent = `Version A (tone only): ${{scored.A.correct}}/${{scored.A.total}} right · Version B (tone + words): ${{scored.B.correct}}/${{scored.B.total}} right`;
  $("tables").innerHTML =
    renderMatrixHtml("Version A (tone only)", scored.A) +
    renderMatrixHtml("Version B (tone + words)", scored.B);
  $("copy-btn").onclick = async () => {{
    const txt = formatCopyText(scored);
    try {{
      await navigator.clipboard.writeText(txt);
      $("copy-status").textContent = "Copied results.";
    }} catch {{
      $("copy-status").textContent = "Clipboard blocked; copy from console.";
      console.log(txt);
    }}
  }};
}}

$("play-btn").onclick = () => playCurrent(false);
$("replay-btn").onclick = () => playCurrent(true);
$("restart-btn").onclick = () => startSession();
document.querySelectorAll("[data-guess]").forEach(btn => {{
  btn.onclick = () => submitGuess(btn.dataset.guess);
}});

document.addEventListener("keydown", e => {{
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if ($("test-card").classList.contains("hidden")) return;
  if (e.key === " ") {{
    if (e.target && e.target.tagName === "BUTTON") return;
    e.preventDefault();
    playCurrent(false);
  }} else if (e.key.toLowerCase() === "r") {{
    e.preventDefault();
    playCurrent(true);
  }} else if (e.key === "1") {{
    e.preventDefault();
    submitGuess("pakka");
  }} else if (e.key === "2") {{
    e.preventDefault();
    submitGuess("lagta_hai");
  }} else if (e.key === "3") {{
    e.preventDefault();
    submitGuess("proof_kahan");
  }}
}});

startSession();
</script>
</body>
</html>
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dry-run", action="store_true", help="Validate scripts and count requests/chars without calling API")
    args = ap.parse_args()

    model = env("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    speaker = env("SARVAM_TTS_SPEAKER", "aparna_en_companion")
    language = env("SARVAM_TTS_LANGUAGE", "en-IN")
    expressive = is_expressive_model(model)
    model_label = "expressive" if expressive else "flash"

    clips = build_clips(expressive=expressive)
    errs = validate_clips(clips)
    if errs:
        raise SystemExit("Validation failed:\n  " + "\n  ".join(errs))

    total_chars = sum(len(c["text"]) for c in clips)
    print(f"Certainty test: {len(clips)} clips | voice={speaker} | model={model_label} | total_chars={total_chars}")
    for c in clips:
        print(f"  {c['id']:<24} {len(c['text']):>3} chars  {c['settings']}  {c['text']}")

    if args.dry_run:
        print("\nDry run: 0 API calls sent.")
        return

    out = DATA / "certainty_test"
    clips_dir = out / "clips"
    clips_dir.mkdir(parents=True, exist_ok=True)

    meta_items = []
    new_reqs = 0
    cached_reqs = 0
    failed = []
    for c in clips:
        body = {
            "text": c["text"],
            "language_code": language,
            "model": model,
            "speaker": speaker,
            **c["settings"],
            "enable_preprocessing": True,
            "speech_sample_rate": 22050,
            "output_audio_codec": "wav",
        }
        if not expressive:
            body["temperature"] = c["temperature"]
        try:
            wav, info = tts(body)
            secs = round(wav_seconds(wav), 2)
            rel = f"clips/{c['id']}.wav"
            (clips_dir / f"{c['id']}.wav").write_bytes(wav)
            if info.get("cached"):
                cached_reqs += 1
            else:
                new_reqs += 1
            meta_items.append({
                "id": c["id"],
                "claim_id": c["claim_id"],
                "source": c["source"],
                "true_level": c["true_level"],
                "version": c["version"],
                "level": c["level"],
                "chars": len(c["text"]),
                "seconds": secs,
                "warnings": info.get("warnings") or [],
                "file": rel,
            })
            status = "cached" if info.get("cached") else "new"
            warn = f" WARN:{info['warnings']}" if info.get("warnings") else ""
            print(f"  ok  {c['id']:<24} {secs:>5.2f}s  {status}{warn}", flush=True)
        except Exception as e:
            # Log error type only — never raw messages that could echo private model IDs
            failed.append((c["id"], type(e).__name__))
            print(f"  ERR {c['id']:<24} {type(e).__name__}", flush=True)

    manifest = {
        "speaker": speaker,
        "language": language,
        "model_type": model_label,
        "total_clips": len(meta_items),
        "new_requests": new_reqs,
        "cached_requests": cached_reqs,
        "total_chars": total_chars,
        "failed": failed,
        "clips": meta_items,
    }
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "index.html").write_text(render_html(meta_items), encoding="utf-8")

    print(f"\nDone: {len(meta_items)}/{len(clips)} clips | {new_reqs} new, {cached_reqs} cached | {total_chars} chars")
    print(f"Open: {out / 'index.html'}")
    if failed:
        raise SystemExit(f"{len(failed)} clip(s) failed: {failed}")


if __name__ == "__main__":
    main()
