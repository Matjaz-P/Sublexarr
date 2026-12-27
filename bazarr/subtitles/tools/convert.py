"""Create UTF-8 SRT sidecars without translating or modifying the source."""

from pathlib import Path

import pysubs2

from app.jobs_queue import jobs_queue
from .output import staged_subtitle

TEXT_FORMATS = {".ass", ".ssa", ".vtt", ".smi", ".sami", ".ttml"}


def convert_to_srt(source):
    source = Path(source)
    if source.suffix.lower() not in TEXT_FORMATS:
        raise ValueError("Unsupported text subtitle format")
    target = source.with_suffix(".srt")
    with staged_subtitle(target, overwrite=False) as temporary:
        subs = pysubs2.load(str(source), encoding="utf-8-sig")
        subs.events = [cue for cue in subs.get_text_events() if cue.plaintext.strip()]
        if not subs:
            raise ValueError("No readable text in this subtitle")
        subs.save(temporary, format_="srt", encoding="utf-8")
    return str(target)


def convert_external_subtitle(source, media_type, metadata, media_id, job_id=None):
    if not job_id:
        jobs_queue.add_job_from_function("Convert subtitles to SRT", is_progress=False)
        return
    from api.subtitles.subtitles import postprocess_subtitles

    destination = convert_to_srt(source)
    postprocess_subtitles(destination, media_type, metadata, media_id)
    jobs_queue.update_job_name(job_id=job_id, new_job_name=f"Converted to {destination}")
    return destination
