"""Shared local OCR for the server and desktop. No database or job queue imports."""

import logging
import os

import numpy as np
from PIL import Image, ImageOps
import pysubs2

BITMAP_CODECS = {"hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle"}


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


def read_events(packets, stream, ocr, check, progress):
    """A PGS clear is an empty display set. DVD tracks may specify explicit ends."""
    pending = None
    count = 0
    for packet in packets:
        if not packet.size:
            continue
        check()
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
            progress(count)
    if pending is not None:
        if pending.end <= pending.start:
            # Final cue on a stream with no explicit end or closing clear.
            pending.end = pending.start + 4000
        yield pending


def recognize(video_path, track_id, language, local_data, check, progress):
    os.environ.setdefault("OMP_THREAD_LIMIT", "1")
    try:
        import av
        import tesserocr
    except ImportError as error:
        raise RuntimeError("Bitmap OCR requires the packages in ocr-requirements.txt") from error

    options = {"path": str(local_data)} if (local_data / f"{language}.traineddata").is_file() else {}
    try:
        engine = tesserocr.PyTessBaseAPI(lang=language, psm=tesserocr.PSM.SINGLE_BLOCK, **options)
    except RuntimeError as error:
        raise RuntimeError(f"Install Tesseract language data for {language} in {local_data}") from error

    protocols = "none" if hasattr(video_path, "read") else "file"
    with engine, av.open(video_path, options={"protocol_whitelist": protocols}) as media:
        track = next((s for s in media.streams.subtitles if s.index == track_id), None)
        if track is None or track.codec_context.name not in {"pgssub", "dvdsub", "dvbsub", *BITMAP_CODECS}:
            raise ValueError("Selected stream is not a supported bitmap subtitle track")
        for stream in media.streams:
            if stream.index != track.index:
                stream.discard = av.stream.Discard.all
        subs = pysubs2.SSAFile()
        subs.events = list(read_events(media.demux(track), track, engine, check, progress))
    if not subs:
        raise ValueError("OCR found no readable subtitles. Check the track and language data.")
    check()
    return subs
