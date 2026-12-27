"""Read image-based subtitle streams locally, without decoding the video."""

import hashlib
import json
import logging
import os
from pathlib import Path
from threading import Lock

import numpy as np
import pysubs2
from PIL import Image, ImageOps

from app.get_args import args
from app.jobs_queue import jobs_queue
from .output import staged_subtitle

BITMAP_CODECS = {"hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle"}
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


def _prepare_image(rect):
    """PyAV exposes palette indices. Estimate the background from the border and
    the lettering from the interiors of the strokes, ignoring the outline."""
    pixels = np.frombuffer(rect.planes[0], dtype=np.uint8).reshape(rect.height, rect.width)
    border = np.concatenate((pixels[0], pixels[-1], pixels[:, 0], pixels[:, -1]))
    background = np.bincount(border).argmax()
    foreground = pixels != background
    if not foreground.any():
        return None
    # A separable 5x5 erosion avoids running a rank filter on every pixel.
    # Two-colour captions have no separate outline, so skip this pass entirely.
    if rect.width >= 5 and rect.height >= 5:
        ink = pixels.flat[foreground.argmax()]
        if not np.all((pixels == ink) | ~foreground):
            horizontal = foreground[:, :-4].copy()
            for dx in range(1, 5):
                horizontal &= foreground[:, dx:dx + horizontal.shape[1]]
            interior = horizontal[:-4].copy()
            for dy in range(1, 5):
                interior &= horizontal[dy:dy + interior.shape[0]]
            if interior.any():
                ink = np.bincount(pixels[2:-2, 2:-2][interior]).argmax()
                foreground = pixels == ink
    mask = Image.fromarray(foreground.astype(np.uint8) * 255)
    mask = mask.crop(mask.getbbox())
    if mask.height < 40:
        mask = mask.resize((mask.width * 2, mask.height * 2), Image.Resampling.LANCZOS)
    return ImageOps.expand(ImageOps.invert(mask), border=15, fill=255)


def _read_events(packets, stream, ocr, job_id):
    """A PGS clear is an empty display set. DVD tracks may specify explicit ends."""
    pending = None
    count = 0
    for packet in packets:
        if not packet.size:
            continue
        jobs_queue.raise_if_cancel_requested(job_id)
        display = stream.decode2(packet)
        if display is None:
            continue
        if display.pts is not None and display.pts >= 0:
            pts = round(display.pts / 1000)  # AVSubtitle uses microseconds.
        elif packet.pts is not None:
            pts = round(packet.pts * packet.time_base * 1000)
        else:
            continue
        start = max(0, pts + display.start_display_time)
        if pending is not None:
            if pending.end == 0 or pending.end > start:
                pending.end = start
            if pending.end > pending.start:
                yield pending
            pending = None
        if not display:
            continue

        lines = []
        for rect in sorted(display, key=lambda r: (r.y, r.x)):
            if not rect.width or not rect.height or not rect.planes:
                continue
            image = _prepare_image(rect)
            if image is None:
                continue
            # Keep the raw buffer alive through recognition. No PNG encode/decode.
            raw = image.tobytes()
            ocr.SetImageBytes(raw, image.width, image.height, 1, image.width)
            lines.extend(line.strip() for line in ocr.GetUTF8Text().splitlines() if line.strip())
        if not lines:
            logging.warning("No text recognized in subtitle at %d ms", start)
            continue

        end = 0
        if display.start_display_time < display.end_display_time < 0xFFFFFFFF:
            end = pts + display.end_display_time
        elif packet.duration:
            end = pts + round(packet.duration * packet.time_base * 1000)
        pending = pysubs2.SSAEvent(start=start, end=end)
        pending.plaintext = "\n".join(lines)
        count += 1
        if count == 1 or count % 25 == 0:
            jobs_queue.update_job_progress(job_id=job_id, progress_message=f"Recognized {count} subtitles")
    if pending is not None:
        if pending.end <= pending.start:
            # Final cue on a stream with no explicit end or closing clear.
            pending.end = pending.start + 4000
        yield pending


def recognize_subtitles(video_path, track_id, language, destination, job_id):
    os.environ.setdefault("OMP_THREAD_LIMIT", "1")
    try:
        import av
        import tesserocr
    except ImportError as error:
        raise RuntimeError("Bitmap OCR requires the packages in ocr-requirements.txt") from error

    local_data = Path(args.config_dir, "tessdata")
    options = {"path": str(local_data)} if (local_data / f"{language}.traineddata").is_file() else {}
    try:
        engine = tesserocr.PyTessBaseAPI(lang=language, psm=tesserocr.PSM.SINGLE_BLOCK, **options)
    except RuntimeError as error:
        raise RuntimeError(f"Install Tesseract language data for {language} in {local_data}") from error

    with engine, av.open(video_path) as media:
        track = next((s for s in media.streams.subtitles if s.index == track_id), None)
        if track is None or track.codec_context.name not in {"pgssub", "dvdsub", "dvbsub", *BITMAP_CODECS}:
            raise ValueError("Selected stream is not a supported bitmap subtitle track")
        for stream in media.streams:
            if stream.index != track.index:
                stream.discard = av.stream.Discard.all
        subs = pysubs2.SSAFile()
        subs.events = list(_read_events(media.demux(track), track, engine, job_id))
    if not subs:
        raise ValueError("OCR found no readable subtitles. Check the track and language data.")
    jobs_queue.raise_if_cancel_requested(job_id)
    subs.save(destination, format_="srt", encoding="utf-8")
