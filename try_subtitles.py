"""Translate three short English SRT samples with the same Gemini client Bazarr uses."""

import argparse
from copy import copy
from html import escape
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
sys.path[:0] = [str(ROOT / "libs"), str(ROOT / "bazarr")]
import requests
import srt
from utilities.gemini import request_gemini

SAMPLES = ROOT / "subtitle-samples"
KEY_FILE = ROOT / ".env.gemini"
COUNT = 24


def credentials():
    if not KEY_FILE.exists():
        KEY_FILE.write_text("GEMINI_API_KEY=\nGEMINI_MODEL=gemini-3.1-flash-lite\n", encoding="utf-8")
    fields = {}
    for line in KEY_FILE.read_text(encoding="utf-8-sig").splitlines():
        name, _, value = line.partition("=")
        fields[name.strip()] = value.strip().strip("\"'")
    return fields.get("GEMINI_API_KEY"), fields.get("GEMINI_MODEL") or "gemini-3.1-flash-lite"


def timings(cues):
    return [(cue.index, cue.start, cue.end) for cue in cues]


def save(path, cues):
    content = srt.compose(cues, reindex=False)
    if timings(srt.parse(content)) != timings(cues):
        raise ValueError("Invalid subtitle timing or cue count")
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8") as file:
        file.write(content)


def preview():
    """Create a private offline comparison. Subtitle text is always escaped."""
    panels = []
    for path in sorted((SAMPLES / "clips").glob("*.en.srt")):
        title = escape(path.name[:-7])
        name = path.name[:-7] + ".sl.srt"
        original = list(srt.parse(path.read_text(encoding="utf-8-sig")))
        columns = [("English", original)]
        for label, folder in (("Slovenian reference", "reference"), ("Gemini", "clips")):
            target = SAMPLES / folder / name
            if target.is_file():
                lines = list(srt.parse(target.read_text(encoding="utf-8-sig")))
                if timings(lines) != timings(original):
                    raise ValueError(f"Timing mismatch in {target}")
                columns.append((label, lines))
        headings = "".join(f"<th>{label}</th>" for label, _ in columns)
        rows = []
        for i, cue in enumerate(original):
            stamp = srt.timedelta_to_srt_timestamp(cue.start)
            cells = "".join("<td>" + escape(lines[i].content).replace("&lt;i&gt;", "<i>")
                            .replace("&lt;/i&gt;", "</i>") + "</td>" for _, lines in columns)
            rows.append(f"<tr><td>{stamp}</td>{cells}</tr>")
        panels.append(f"<details open><summary>{title} · {len(original)} cues</summary>"
                      f"<table><thead><tr><th>Start</th>{headings}</tr></thead>"
                      f"<tbody>{''.join(rows)}</tbody></table></details>")
    page = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>English to Slovenian | Subtitle review</title>
<style>
body{background:#12161c;color:#f0f3f5;font:16px/1.5 system-ui;margin:4vw auto;max-width:1220px;padding:0 3vw}
h1{font-size:clamp(24px,4vw,36px);margin:0}p{color:#aab8ca;margin:.5em 0 2em}
details{margin:1em 0;background:#1a202a;border-radius:12px;overflow:auto}
summary{padding:1em;color:#83e5cf;font-weight:650;cursor:pointer}
table{width:100%;border-collapse:collapse;min-width:660px}
td,th{text-align:left;padding:.8rem 1rem;border-top:1px solid #303846;vertical-align:top}
td{white-space:pre-line}th{color:#b4c6de;font-size:.86em}
td:first-child{width:9em;color:#aab8ca;font:13px/1.8 monospace}tr:hover{background:#232d3b}
</style><h1>English → Slovenian</h1>
<p>Original timestamps · The reference translations were written separately.
Gemini results appear in their own column after a successful test.</p>"""
    (SAMPLES / "Review.html").write_text(page + "".join(panels) + "</html>", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepare", action="store_true", help="Extract samples locally without contacting Google")
    args = parser.parse_args()
    key, model = credentials()
    inputs = sorted((SAMPLES / "english").glob("*.en.srt"))[:3]
    if not inputs:
        sys.exit("Place English files ending in .en.srt in subtitle-samples/english.")
    for source in inputs:
        cues = list(srt.parse(source.read_text(encoding="utf-8-sig")))[:COUNT]
        if not cues:
            sys.exit(f"No readable subtitles in {source.name}")
        sample = SAMPLES / "clips" / source.name
        output = sample.with_name(sample.name[:-7] + ".sl.srt")
        if not sample.exists():
            save(sample, cues)
        elif srt.compose(cues, reindex=False) != sample.read_text(encoding="utf-8-sig"):
            sys.exit(f"{sample.name} has changed. Move the old sample pair before retrying.")
        print(f"{sample.name} - {len(cues)} English cues")
        if args.prepare or not key:
            continue
        if output.exists():
            print(f"  Skipping existing {output.name}")
            continue
        batch = [{"index": str(i), "content": cue.content} for i, cue in enumerate(cues)]
        try:
            texts = request_gemini(model, key, batch, "Slovenian")
        except requests.HTTPError as error:
            code = error.response.status_code
            reason = {400: "check key and model", 403: "check API access", 404: "check the model ID",
                      429: "quota or rate limit reached"}.get(code, "try again later")
            sys.exit(f"Gemini returned HTTP {code} ({reason}). Stopping without retries.")
        except (requests.RequestException, ValueError, RuntimeError):
            sys.exit("Gemini did not return a usable translation. No partial file was saved.")
        translated = [copy(cue) for cue in cues]
        for cue, text in zip(translated, texts, strict=True):
            cue.content = text
        save(output, translated)
        print(f"  Saved {output.name} with all original timestamps.")
    if not args.prepare and not key:
        sys.exit("Paste the Google AI Studio key into .env.gemini, save it and run this again.")


if __name__ == "__main__":
    try:
        main()
    finally:
        if (SAMPLES / "clips").is_dir():
            preview()
