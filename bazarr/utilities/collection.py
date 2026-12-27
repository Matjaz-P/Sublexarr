"""Scan a mounted library and bind subtitle actions to files verified during the scan."""

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from importlib.util import find_spec
import logging
import os
import re
from pathlib import Path
from threading import Event, Lock, Thread
from uuid import uuid4

from desktop.library import SKIP_DIRS, Track, probe
from desktop.organizer import LANGUAGES, SUBDIRS, _link, _parts, check_file, scan

MAX_FILES = 50000
MAX_IMAGE = 8 * 1024 * 1024


def output_path(video, language, flags):
    if language not in LANGUAGES or not set(flags).issubset({'forced', 'sdh', 'synced'}):
        raise ValueError('Invalid subtitle filename.')
    return video.with_name('.'.join([video.stem, language, *flags, 'srt']))


def media_root():
    return Path(os.environ.get('SUBLEXARR_MEDIA_ROOT', '/shared/media'))


def collection_folder(relative):
    """Only allow directories below the operator's mount, never browser-supplied absolute paths."""
    root = media_root()
    if not root.is_absolute() or not root.is_dir():
        raise ValueError('Media folder unavailable. Mount your library or set SUBLEXARR_MEDIA_ROOT.')
    root = root.resolve(strict=True)
    if not isinstance(relative, str) or "\0" in relative:
        raise ValueError("Invalid folder.")
    path = Path(relative)
    if root == root.parent or path.anchor or '\\' in relative or any(p.startswith('.') for p in path.parts):
        raise ValueError('Choose a subfolder inside the media folder.')
    folder = root
    for part in path.parts:
        folder = folder / part
        if _link(folder.lstat()):
            raise ValueError('Choose a folder without symbolic links.')
    if not folder.is_dir() or not folder.resolve(strict=True).is_relative_to(root):
        raise ValueError('Choose a folder inside the media folder.')
    return folder


def collection_options():
    options = dict(root=str(media_root()), folders=[], available=False, languages=LANGUAGES,
                   canProbe=find_spec('av') is not None)
    try:
        with os.scandir(collection_folder('')) as files:
            options['folders'] = sorted(f.name for f in files if not f.name.startswith('.')
                                        and f.is_dir(follow_symlinks=False) and not _link(f.stat(follow_symlinks=False)))
        options['available'] = True
    except (ValueError, RuntimeError, OSError):
        pass
    return options


def _sidecars(plan):
    sources = defaultdict(list)
    for entry in plan.entries:
        video = entry.video
        if (not video and len(entry.choices) == 1 and entry.source.parent.name.lower() in SUBDIRS
                and not _parts(entry.source.stem)[0]):
            video = entry.choices[0]
        if video and entry.signature[-2]:
            sources[video].append(Track(entry.language or 'und', entry.source.suffix[1:].lower(),
                                        sdh=bool({'sdh', 'cc'}.intersection(entry.flags)),
                                        partial='forced' in entry.flags, forced='forced' in entry.flags,
                                        sidecar=entry.source, signature=entry.signature))
    return sources


def profile_rules(profile_id):
    """Reuse the managed-library rules, including cutoffs, language mappings and enhanced groups."""
    if profile_id is None:
        return None, {}
    from app.database import get_profile_cutoff, get_profiles_list
    from subliminal_patch import core
    from subtitles.pool import get_language_equals
    from subtitles.indexer.profile_requirements import calculate_missing_subtitles, calculate_enhanced_missing_subtitles
    profile = get_profiles_list(profile_id)
    if not profile:
        raise ValueError('Choose an existing profile.')
    equals = core._LanguageEquals(get_language_equals())
    cutoff = get_profile_cutoff(profile_id)

    def missing(tracks, audio):
        def matches(item):
            return item['language'] in audio
        actual = [dict(code2=t.language, forced=t.forced, hi=t.sdh) for t in tracks
                  if t.language != 'und' and (not t.partial or t.forced)]
        if profile.get('groups') is not None:
            return calculate_enhanced_missing_subtitles(profile['groups'], profile.get('cutoff'), actual, matches, equals)
        return calculate_missing_subtitles(profile['items'], cutoff, actual, matches, equals)

    return missing, dict(profileName=profile['name'], preferTranslation=bool(profile.get('preferTranslation')))


@dataclass(frozen=True)
class ScannedVideo:
    folder: Path
    video: Path
    signature: tuple
    tracks: tuple
    audio: frozenset
    ambiguous: bool

    def verify(self, relative):
        if (self.ambiguous or self.folder != collection_folder(relative)
                or self.video.resolve(strict=True) != self.video):
            raise ValueError('Rescan the library and check the video name.')
        check_file(self.folder, self.video, self.signature)

    def summary(self, missing):
        row = dict(
            sidecars=sorted({t.language for t in self.tracks if t.sidecar and not t.partial}),
            embedded=sorted({t.language for t in self.tracks if not t.sidecar and not t.partial}),
            tracks=[dict(language=t.language, format=t.codec, embedded=t.sidecar is None, hi=t.sdh,
                         forced=t.forced, partial=t.partial, name=t.sidecar.name if t.sidecar else 'Track ' + str(t.index))
                    for t in self.tracks],
            ambiguous=self.ambiguous,
            writable=not self.ambiguous and os.access(self.video.parent, os.W_OK),
        )
        if missing:
            row['wanted'] = missing(self.tracks, self.audio)
        return row


def _posters(folder):
    try:
        with os.scandir(folder) as files:
            return {f.name.casefold(): Path(f.path) for f in files
                    if f.name.lower().endswith(('.jpg', '.jpeg', '.png')) and f.is_file(follow_symlinks=False)}
    except OSError:
        return {}


def _poster(video, images):
    for stem in (video.stem.casefold() + '-poster', video.stem.casefold(), 'poster', 'folder'):
        for ext in ('.jpg', '.jpeg', '.png'):
            if path := images.get(stem + ext):
                return path
    return None


def _folder_posters(directory, root):
    images = _posters(directory)
    # A season commonly shares artwork with its series. Never walk above
    # the operator-selected subfolder, even if it is itself a season.
    season = re.fullmatch(r'(?:season|s)[ ._-]*(\d{1,2})', directory.name, re.I)
    if season and directory != root:
        series = _posters(directory.parent)
        for stem in (f'season{int(season[1]):02d}-poster', 'poster', 'folder'):
            for ext in ('.jpg', '.jpeg', '.png'):
                if image := series.get(stem + ext):
                    images['series'] = image
                    return images
    return images


def read_poster(root, path):
    """Only return bounded raster images selected by the scanner."""
    if not path or _link(path.lstat()) or not path.is_file() or not path.resolve(strict=True).is_relative_to(root):
        return None
    with path.open('rb') as image:
        if not os.path.samestat(path.lstat(), os.fstat(image.fileno())):
            return None
        data = image.read(MAX_IMAGE + 1)
    if len(data) <= MAX_IMAGE:
        if data.startswith(b'\xff\xd8\xff'):
            return data, 'image/jpeg'
        if data.startswith(b'\x89PNG\r\n\x1a\n'):
            return data, 'image/png'
    return None


class Collection:
    """The web server runs a single process. Publish complete snapshots only."""

    def __init__(self):
        self.lock = Lock()
        self.cancel = Event()
        self.state = {'status': 'idle'}
        self.posters = {}
        self.files = []
        self.rules = None
        self.retired = False

    @property
    def current_id(self):
        with self.lock:
            return self.state.get('id')

    def retire(self):
        with self.lock:
            self.retired = True
            self.cancel.set()

    def file(self, scan_id, index):
        with self.lock:
            self._check_item(scan_id, index)
            file = self.files[index]
            relative = self.state['folder']
        file.verify(relative)
        return file

    def _check_item(self, scan_id, index):
        if (self.retired or self.state.get('id') != scan_id or self.state['status'] != 'complete'
                or type(index) is not int or not 0 <= index < len(self.files)):
            raise ValueError('This scan has changed. Open the latest results.')

    def publish(self, scan_id, index, language, flags, data):
        from dataclasses import replace
        from desktop.organizer import _signature, publish
        with self.lock:
            self._check_item(scan_id, index)
            file = self.files[index]
            file.verify(self.state['folder'])
            target = output_path(file.video, language, flags)
            publish(target, data, video_mode=file.video.lstat().st_mode)
            track = Track(language, 'srt', sdh='sdh' in flags, partial='forced' in flags, forced='forced' in flags,
                          sidecar=target, signature=_signature(target.lstat()))
            updated = replace(file, tracks=(*file.tracks, track))
            self.files[index] = updated
            items = self.state['items'].copy()
            items[index] = dict(items[index], **updated.summary(self.rules))
            self.state['items'] = items
            return target.name

    def snapshot(self):
        with self.lock:
            return self.state.copy()

    def start(self, relative, recursive, embedded, profile_id=None):
        rules, profile = profile_rules(profile_id)
        folder = collection_folder(relative)
        if embedded:
            try:
                import av  # noqa: F401
            except ImportError:
                raise ValueError('Install PyAV or turn off embedded subtitle inspection.') from None
        with self.lock:
            if self.retired or self.state['status'] == 'scanning':
                return False
            self.cancel.clear()
            self.posters = {}
            self.rules = rules
            self.files = []
            self.state = dict(status='scanning', folder=relative, recursive=recursive, embedded=embedded,
                              checked=0, total=0, id=uuid4().hex, profileId=profile_id, **profile)
            Thread(target=self._run, args=(folder, recursive, embedded), daemon=True, name='folder-scan').start()
            return True

    def stop(self, scan_id):
        with self.lock:
            if self.state['status'] == 'scanning' and self.state['id'] == scan_id:
                self.cancel.set()

    def poster(self, scan_id, index):
        with self.lock:
            if scan_id != self.state.get('id') or index not in self.posters:
                return None
            root, path = self.posters[index]
        try:
            return read_poster(root, path)
        except (OSError, RuntimeError):
            return None

    def _run(self, folder, recursive, embedded):
        try:
            from subtitles.folder_sources import identify
            plan = scan(folder, recursive, self.cancel, extra_formats={'.sup'}, skip_dirs=SKIP_DIRS, max_files=MAX_FILES)
            with self.lock:
                self.state['total'] = len(plan.videos)
            external = _sidecars(plan)
            stems = Counter(str(v.with_suffix('')).casefold() for v in plan.videos)
            rows, posters, files = [], {}, []
            previous = None
            for video, signature in sorted(plan.videos.items()):
                if self.cancel.is_set():
                    raise InterruptedError
                if previous != video.parent:
                    previous = video.parent
                    images = _folder_posters(previous, folder)
                if image := _poster(video, images) or images.get("series"):
                    posters[len(rows)] = (folder, image)
                tracks, audio = list(external[video]), set()
                issue = None
                ambiguous = stems[str(video.with_suffix('')).casefold()] != 1
                if ambiguous:
                    issue = 'Several videos share this filename.'
                elif embedded:
                    try:
                        check_file(folder, video, signature)
                        with video.open('rb') as source:
                            if not os.path.samestat(video.lstat(), os.fstat(source.fileno())):
                                raise ValueError
                            tracks.extend(probe(source, audio_languages=audio) if self.rules else probe(source))
                    except (OSError, RuntimeError, ValueError):
                        issue = 'Could not read embedded tracks.'
                item = ScannedVideo(folder, video, signature, tuple(tracks), frozenset(audio), ambiguous)
                files.append(item)
                info = identify(video)
                rows.append(dict(path=video.relative_to(folder).as_posix(), poster=len(rows) in posters,
                                 issue=issue, **info, **item.summary(self.rules)))
                with self.lock:
                    self.state['checked'] = len(rows)
            with self.lock:
                if self.cancel.is_set():
                    raise InterruptedError
                self.posters = posters
                self.files = files
                self.state.update(status='complete', items=rows, warnings=len(plan.warnings),
                                  completed=datetime.now(timezone.utc).isoformat())
        except InterruptedError:
            with self.lock:
                self.state.update(status='cancelled')
        except Exception as error:
            logging.exception('Folder scan failed')
            with self.lock:
                message = str(error) if isinstance(error, ValueError) else 'Unable to scan. Check folder permissions.'
                self.state.update(status='error', message=message)


collection = Collection()
