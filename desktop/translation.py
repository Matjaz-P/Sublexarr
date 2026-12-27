"""Cancellable, one-video-at-a-time translation and local subtitle extraction."""

from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import sys
from tempfile import NamedTemporaryFile

import pysubs2
import requests

from bazarr.utilities.gemini import request_gemini
from desktop.library import READY, TEXT, cache_id
from desktop.organizer import publish, read_file

DEFAULT_MODEL = "gemini-3.1-flash-lite"
BATCH_SIZE = 200
MAX_CHARS = 14000


class Pause(Exception):
    """Stop the queue without discarding successful batches."""


@dataclass
class Budget:
    limit: int
    used: int = 0

    def available(self):
        if self.used >= self.limit:
            raise Pause(f"Stopped at the {self.limit}-request limit. Run again to resume.")


def cache_folder():
    return Path(os.getenv("LOCALAPPDATA") or Path.home() / ".cache") / "Sublexarr" / "Desktop"


def data_folder():
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS) / "tessdata"
    return Path(__file__).resolve().parents[1] / "data" / "tessdata"


def credentials():
    # Only use a trusted launch location. A media directory never supplies credentials.
    directory = (Path(sys.executable).parent if getattr(sys, "frozen", False)
                 else Path(__file__).resolve().parents[1])
    values = {}
    try:
        for line in (directory / ".env.gemini").read_text(encoding="utf-8-sig").splitlines():
            key, _, content = line.partition("=")
            values[key.strip()] = content.strip().strip("\"'")
    except (OSError, UnicodeError):
        pass
    return (os.getenv("GEMINI_API_KEY") or values.get("GEMINI_API_KEY", ""),
            os.getenv("GEMINI_MODEL") or values.get("GEMINI_MODEL") or DEFAULT_MODEL)


def _embedded(path, track, check):
    import av
    subs = pysubs2.SSAFile()
    with av.open(str(path), options={"protocol_whitelist": "file"}) as media:
        stream = next((s for s in media.streams.subtitles if s.index == track.index), None)
        if not stream or stream.codec_context.name != track.codec or track.codec not in TEXT:
            raise ValueError("Selected subtitle track changed. Scan again.")
        for other in media.streams:
            if other.index != track.index:
                other.discard = av.stream.Discard.all
        for packet in media.demux(stream):
            check()
            if not packet.size:
                continue
            display = stream.decode2(packet)
            if not display:
                continue
            if display.pts is not None and display.pts >= 0:
                base = round(display.pts / 1000)
            elif packet.pts is not None:
                base = round(packet.pts * packet.time_base * 1000)
            else:
                raise ValueError("The subtitle stream is missing timestamps.")
            start = max(0, base + display.start_display_time)
            end = base + display.end_display_time
            if not (start < end < base + 0xFFFFFFFF):
                end = base + round((packet.duration or 0) * packet.time_base * 1000)
            if end <= start:
                raise ValueError("The subtitle stream is missing cue durations.")
            for rect in display:
                # FFmpeg's normalized ASS dialogue starts after eight metadata fields.
                fields = (rect.ass or b"").split(b",", 8)
                raw = fields[-1] if len(fields) == 9 else rect.dialogue or rect.text
                if raw:
                    subs.append(pysubs2.SSAEvent(start=start, end=end, text=raw.decode("utf-8")))
    return subs


def read_source(item, check, report):
    item.verify()
    source = item.track
    if source.bitmap:
        from bazarr.utilities.bitmap_ocr import recognize
        report("Reading subtitle images locally…")
        subs = recognize(str(source.sidecar or item.video), source.index,
                         "eng" if source.language == "en" else "slv", data_folder(), check,
                         lambda count: report(f"OCR · {count} captions recognized"))
    elif source.sidecar:
        raw = read_file(source.sidecar, source.signature)
        text = raw.decode("utf-16") if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else raw.decode("utf-8-sig")
        subs = pysubs2.SSAFile.from_string(text, format_=source.codec)
    else:
        report("Extracting text from the embedded track…")
        subs = _embedded(item.video, source, check)
    check()
    cues = [[e.start, e.end, e.plaintext.strip()] for e in subs.get_text_events() if e.plaintext.strip()]
    if not cues or any(end <= start or start < 0 for start, end, _ in cues):
        raise ValueError("No readable subtitles with valid timing.")
    return cues


def _render(cues, texts):
    subs = pysubs2.SSAFile()
    for (start, end, _), text in zip(cues, texts, strict=True):
        event = pysubs2.SSAEvent(start=start, end=end)
        event.plaintext = text
        subs.append(event)
    output = subs.to_string("srt")
    parsed = pysubs2.SSAFile.from_string(output, format_="srt")
    if len(parsed) != len(cues) or any(
        (e.start, e.end) != (start, end) or not e.plaintext.strip()
        for e, (start, end, _) in zip(parsed, cues)
    ):
        raise ValueError("SRT validation failed. No file was published.")
    return output.encode("utf-8")


def batches(cues, start=0):
    while start < len(cues):
        batch, size = [], 0
        for index in range(start, min(start + BATCH_SIZE, len(cues))):
            content = cues[index][2]
            if batch and size + len(content) > MAX_CHARS:
                break
            if len(content) > MAX_CHARS:
                raise ValueError("One caption is too long to translate safely.")
            batch.append({"index": str(index), "content": content})
            size += len(content)
        yield batch
        start += len(batch)


def _cache_path(item, model, directory):
    track = item.track
    identity = ["sl-1", item.video, item.signature, track.sidecar, track.signature,
                track.index, track.codec, track.sdh, model]
    return directory / "progress" / (cache_id(*identity) + ".json")


def _save(path, cues, translated):
    path.parent.mkdir(parents=True, exist_ok=True)
    file = NamedTemporaryFile(dir=path.parent, delete=False, mode="w", encoding="utf-8")
    temporary = Path(file.name)
    try:
        with file:
            json.dump([cues, translated], file, ensure_ascii=False)
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def _restore(path):
    if not path.is_file():
        return None
    try:
        cues, translated = json.loads(path.read_text(encoding="utf-8"))
        if (isinstance(cues, list) and cues and isinstance(translated, list) and len(translated) <= len(cues)
                and all(isinstance(s, str) and s.strip() for s in translated)
                and all(isinstance(start, int) and isinstance(end, int) and 0 <= start < end
                        and isinstance(text, str) and text.strip() for start, end, text in cues)):
            return cues, translated
    except (ValueError, TypeError):
        pass
    raise ValueError("Local checkpoint damaged. Clear saved progress and retry.")


def _request(model, key, batch):
    try:
        return request_gemini(model, key, batch, "Slovenian", "The source language is English.", timeout=150)
    except requests.HTTPError as error:
        status = error.response.status_code
        reason = {400: "Check the Gemini key and model.", 401: "Check the Gemini key.",
                  403: "Check project access and API key.", 404: "Check the model ID.",
                  429: "Quota or rate limit reached. Retry after your limit resets."}
        raise Pause(f"Gemini HTTP {status}. {reason.get(status, 'Retry later.')}") from None
    except requests.RequestException:
        raise Pause("Gemini connection failed or timed out. Check the network and retry.") from None
    except (ValueError, RuntimeError):
        raise Pause("Gemini returned incomplete or mismatched cues. Saved batches are safe.") from None


def process(item, *, key, model, budget, directory, cancel, report, local=False):
    """Process a checked row. Only the single _request call sends dialogue to Gemini."""
    def check():
        if cancel.is_set():
            raise Pause("Stopped. Completed batches have been saved.")

    check()
    item.verify()
    if local:
        if not item.local_export:
            raise ValueError("Select an embedded or bitmap subtitle to export.")
    else:
        if item.state not in READY or item.track.language != "en":
            raise ValueError("Only missing full English-to-Slovenian pairs can be translated.")
        if not key.strip() or not re.fullmatch(r"[a-zA-Z0-9._-]+", model):
            raise Pause("Enter a Gemini API key and a valid model ID.")
    target = item.destination(item.track.language if local else "sl")

    def check_target():
        # Another application can finish a translation while this job is waiting.
        names = [target] if local else [item.video.with_name(f"{item.video.stem}.sl{suffix}.srt")
                                        for suffix in ("", ".sdh", ".hi", ".cc")]
        for path in names:
            if os.path.lexists(path):
                raise FileExistsError(f"Existing file kept: {path.name}")

    check_target()
    if not os.access(target.parent, os.W_OK):
        raise PermissionError("The video folder is read-only.")
    if local:
        cues = read_source(item, check, report)
        translated = [c[2] for c in cues]
    else:
        checkpoint = _cache_path(item, model, directory)
        saved = _restore(checkpoint)
        if saved:
            cues, translated = saved
            report(f"Resuming after {len(translated)} of {len(cues)} cues")
        else:
            budget.available()
            cues = read_source(item, check, report)
            translated = []
            _save(checkpoint, cues, translated)
        for batch in batches(cues, len(translated)):
            check()
            budget.available()
            check_target()
            budget.used += 1
            report(f"Gemini · cues {len(translated)+1}–{len(translated)+len(batch)} of {len(cues)}"
                   f" · request {budget.used}/{budget.limit}")
            texts = _request(model, key.strip(), batch)
            translated.extend(texts)
            _save(checkpoint, cues, translated)
    check()
    data = _render(cues, translated)
    item.verify()
    check_target()
    check()
    publish(target, data)
    if not local:
        try:
            checkpoint.unlink(missing_ok=True)
        except OSError:
            report("Translation saved. The local checkpoint could not be removed.")
    return target
