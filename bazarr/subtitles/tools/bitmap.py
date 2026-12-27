"""Read image-based subtitle streams locally, without decoding the video."""

import hashlib
import json
import logging
import os
from pathlib import Path
from threading import Lock

from app.get_args import args
from app.jobs_queue import jobs_queue
from .output import staged_subtitle

from utilities.bitmap_ocr import BITMAP_CODECS, read_events, recognize

_OCR_LOCK = Lock()


def _signature(path):
    stat = path.stat()
    return [stat.st_size, stat.st_mtime_ns]


def extract_bitmap(source, track_id, language, destination, job_id, for_translation=False):
    """Run at most one local OCR job. Reuse an unchanged SRT on subsequent translations."""
    while not _OCR_LOCK.acquire(timeout=0.5):
        jobs_queue.raise_if_cancel_requested(job_id)
    try:
        jobs_queue.raise_if_cancel_requested(job_id)
        video = Path(source if isinstance(source, (str, os.PathLike)) else source.name)
        target = Path(destination)
        model = Path(args.config_dir, "tessdata", f"{language}.traineddata")
        identity = [str(video), _signature(video), track_id, language, str(target),
                    _signature(model) if model.is_file() else None]
        digest = hashlib.sha256(json.dumps(identity).encode()).hexdigest()
        # Fixed slots bound the number of receipts. No subtitle text or media paths are stored.
        receipt = Path(args.config_dir, "cache", "ocr", digest[:3] + ".json")
        if for_translation and target.exists():
            alternate = target.with_name(f"{target.stem}.track-{track_id}{target.suffix}")
            try:
                previous = json.loads(receipt.read_text(encoding="utf-8"))
                for candidate in (target, alternate):
                    if candidate.is_file() and previous == [digest, candidate.name, _signature(candidate)]:
                        return str(candidate), True
            except (OSError, ValueError):
                pass
            target = alternate
        with staged_subtitle(target, overwrite=False) as temporary:
            recognize_subtitles(source, track_id, language, temporary, job_id)
        try:
            with staged_subtitle(receipt) as temporary:
                data = [digest, target.name, _signature(target)]
                Path(temporary).write_text(json.dumps(data), encoding="utf-8")
        except OSError:
            logging.warning("Could not save OCR cache metadata")
        return str(target), False
    finally:
        _OCR_LOCK.release()


def _progress(job_id, count):
    jobs_queue.update_job_progress(job_id=job_id, progress_message=f"Recognized {count} subtitles")


def _read_events(packets, stream, ocr, job_id):
    return read_events(packets, stream, ocr, lambda: jobs_queue.raise_if_cancel_requested(job_id),
                       lambda count: _progress(job_id, count))


def recognize_subtitles(video_path, track_id, language, destination, job_id):
    subs = recognize(video_path, track_id, language, Path(args.config_dir, "tessdata"),
                     lambda: jobs_queue.raise_if_cancel_requested(job_id),
                     lambda count: _progress(job_id, count))
    subs.save(destination, format_="srt", encoding="utf-8")
