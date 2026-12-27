"""One-off actions bound to a verified scan. Only explicit publication writes to the library."""
from collections import OrderedDict
from dataclasses import dataclass
import os
from pathlib import Path
import secrets
from tempfile import TemporaryDirectory
from threading import Lock
from time import monotonic

import pysubs2

from desktop.embedded import extract_text
from desktop.organizer import LANGUAGES, MAX_BYTES, SUBTITLES, check_file, read_file
from utilities.collection import collection, output_path
from utilities.folder_libraries import libraries


@dataclass(frozen=True)
class Preview:
    scan_id: str
    index: int
    language: str
    flags: tuple
    filename: str
    cues: int
    sample: str
    payload: bytes
    expires: float


# Do not leave uploaded captions, translated dialogue or credentials in browser storage.
_cache = OrderedDict()
_lock = Lock()
LIFETIME = 30 * 60


def _expire():
    while _cache and next(iter(_cache.values())).expires <= monotonic():
        _cache.popitem(last=False)


def in_use(scan_id):
    """Keep automatic refreshes from discarding a job or its pending review."""
    from app.jobs_queue import jobs_queue
    with _lock:
        _expire()
        if any(entry.scan_id == scan_id for entry in _cache.values()):
            return True
    return any(job['module'] == __name__ and job['kwargs'].get('scan_id') == scan_id
               for status in ('pending', 'running') for job in jobs_queue.list_jobs_from_queue(status=status))


def get_preview(token):
    with _lock:
        _expire()
        result = _cache.get(token) if isinstance(token, str) else None
        if not result:
            raise ValueError('This preview expired. Prepare a new subtitle.')
        return result


def scanner(scan_id):
    job = collection if scan_id == collection.current_id else libraries.by_scan(scan_id)
    if not job:
        raise ValueError('This scan is no longer available.')
    return job


def save_preview(token):
    item = get_preview(token)
    return scanner(item.scan_id).publish(item.scan_id, item.index, item.language, item.flags, item.payload)


def parse(data, codec='srt'):
    if not data or len(data) > MAX_BYTES or '.' + codec not in SUBTITLES:
        raise ValueError('Use a text subtitle up to 10 MiB.')
    encoding = 'utf-16' if data.startswith((b'\xff\xfe', b'\xfe\xff')) else 'utf-8-sig'
    text = data.decode(encoding)
    if '\0' in text:
        raise ValueError('Invalid text subtitle.')
    try:
        subs = pysubs2.SSAFile.from_string(text, format_=codec)
    except Exception as exc:
        raise ValueError('Could not parse subtitle data.') from exc
    events = [event for event in subs.get_text_events() if event.plaintext.strip()]
    subs.events = events
    if not events or any(e.start < 0 or e.end <= e.start for e in events):
        raise ValueError('No valid timed captions.')
    return subs


def preview(scan_id, index, language, data, hi=False, forced=False, synced=False):
    item = scanner(scan_id).file(scan_id, index)
    subs = parse(data)
    flags = tuple(name for name, enabled in [('forced', forced), ('sdh', hi), ('synced', synced)] if enabled)
    target = output_path(item.video, language, flags)
    payload = subs.to_string('srt').encode('utf-8')
    if len(payload) > MAX_BYTES:
        raise ValueError('Output too large.')
    token = secrets.token_urlsafe(24)
    with _lock:
        _expire()
        while len(_cache) >= 24 or sum(len(entry.payload) for entry in _cache.values()) + len(payload) > 32 * 1024 * 1024:
            _cache.popitem(last=False)
        _cache[token] = Preview(scan_id, index, language, flags, target.name, len(subs), subs[0].plaintext[:240],
                                payload, monotonic() + LIFETIME)
    return describe(token)


def describe(token):
    entry = get_preview(token)
    item = scanner(entry.scan_id).file(entry.scan_id, entry.index)
    target = output_path(item.video, entry.language, entry.flags)
    return dict(token=token, filename=entry.filename, cues=entry.cues, sample=entry.sample,
                exists=os.path.lexists(target), writable=os.access(target.parent, os.W_OK))


def source_track(item, number):
    if type(number) is not int or not 0 <= number < len(item.tracks):
        raise ValueError('Select a scanned track.')
    source = item.tracks[number]
    if source.sidecar:
        check_file(item.folder, source.sidecar, source.signature)
        if source.sidecar.resolve(strict=True) != source.sidecar:
            raise ValueError('Rescan the folder before using this track.')
    if source.partial and not source.forced:
        raise ValueError('This track is not full dialogue.')
    return source


def _read(item, track, language, job_id):
    from app.get_args import args
    from app.jobs_queue import jobs_queue
    from languages.get_languages import alpha3_from_alpha2

    def check():
        jobs_queue.raise_if_cancel_requested(job_id)

    check()
    if track.sidecar and not track.bitmap and track.codec != 'sup':
        return parse(read_file(track.sidecar, track.signature), track.codec)
    with (track.sidecar or item.video).open('rb') as stream:
        check_file(item.folder, track.sidecar or item.video, track.signature if track.sidecar else item.signature)
        if not os.path.samestat((track.sidecar or item.video).lstat(), os.fstat(stream.fileno())):
            raise ValueError('File changed.')
        if track.bitmap or track.codec == 'sup':
            from subtitles.tools.bitmap import _OCR_LOCK
            from utilities.bitmap_ocr import recognize
            with _OCR_LOCK:
                check()
                return recognize(stream, track.index if track.index is not None else 0,
                                 alpha3_from_alpha2(language), Path(args.config_dir, 'tessdata'), check,
                                 lambda count: jobs_queue.update_job_progress(
                                     job_id=job_id, progress_message=f'OCR · {count} captions'))
        return extract_text(stream, track, check)


def _translate(path, src, dest, language, target, track, service, job_id):
    from app.config import settings
    from languages.get_languages import alpha3_from_alpha2
    from subtitles.tools.translate.core.translator_utils import convert_language_codes
    from subtitles.tools.translate.services.translator_factory import TranslatorFactory

    if not service or settings.translator.translator_type != service:
        raise ValueError('Translation provider changed.')
    lang, code = convert_language_codes(target, track.forced, track.sdh)
    translator = TranslatorFactory.create_translator(
        service, source_srt_file=str(src), dest_srt_file=str(dest), lang_obj=lang, from_lang=language,
        to_lang=alpha3_from_alpha2(target), media_type='folder', video_path=str(path), orig_to_lang=code,
        forced=track.forced, hi=track.sdh, sonarr_series_id=None, sonarr_episode_id=None, radarr_id=None)
    if not translator.translate(job_id=job_id) or not dest.is_file():
        raise ValueError('Translation failed.')


def _sync(video, src, language, track, job_id):
    from app.config import settings
    from subtitles.tools.subsyncer import SubSyncer
    config = settings.subsync
    if config.debug:
        raise ValueError('Turn off synchronization debug mode first.')
    result = SubSyncer().sync(str(video), str(src), language, track.sdh, track.forced,
                              str(config.max_offset_seconds), config.no_fix_framerate, config.gss,
                              job_id=job_id, force_sync=True, quality_min_score=config.quality_min_score,
                              quality_max_offset_seconds=config.quality_max_offset_seconds,
                              quality_max_framerate_deviation=config.quality_max_framerate_deviation)
    if not result or (isinstance(result, dict) and not result.get('sync_was_successful')):
        raise ValueError('No reliable alignment.')


def validate_languages(track, action, language, target):
    if (not isinstance(language, str) or language not in LANGUAGES
            or not isinstance(target, str) or target not in LANGUAGES
            or (action == 'translate') == (language == target)
            or (track.language in LANGUAGES and track.language != language)):
        raise ValueError('Check the subtitle languages.')


def process(scan_id, index, action, number, language, target, service, job_id):
    """Run on the existing cancellable jobs queue. Processing always targets a private temporary file."""
    from app.jobs_queue import jobs_queue, JobCanceled, JobFailed
    try:
        item = scanner(scan_id).file(scan_id, index)
        track = source_track(item, number)
        validate_languages(track, action, language, target)
        subs = _read(item, track, language, job_id)
        jobs_queue.raise_if_cancel_requested(job_id)
        data = subs.to_string('srt').encode('utf-8')
        parse(data)
        with TemporaryDirectory(prefix='sublexarr-') as tmp:
            src = Path(tmp, 'source.srt')
            src.write_bytes(data)
            if action == 'translate':
                dest = Path(tmp, 'translated.srt')
                _translate(item.video, src, dest, language, target, track, service, job_id)
                data = dest.read_bytes()
            elif action == 'sync':
                _sync(item.video, src, language, track, job_id)
                data = src.read_bytes()
            elif action != 'convert':
                raise ValueError('Unknown action.')
        jobs_queue.raise_if_cancel_requested(job_id)
        return preview(scan_id, index, target, data, track.sdh, track.forced, action == 'sync')['token']
    except JobCanceled:
        raise
    except Exception as exc:
        # Keep upstream exceptions, provider keys and submitted text out of the web response.
        raise JobFailed(f'Folder {action} failed ({type(exc).__name__}). Check the file and settings.') from None
