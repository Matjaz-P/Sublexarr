"""One-off subtitle lookups for videos selected by the standalone folder scanner.

The caller authorizes the media path and handles any subsequent file publication.
No manager metadata refiners or manager download jobs run here.
"""
from collections import OrderedDict
from dataclasses import dataclass
from pathlib import Path
import logging
import re
import secrets
import stat
from threading import Lock
from time import monotonic


class FolderSourceError(Exception):
    """A message safe to display without disclosing paths or provider credentials."""


# Inventory scans can cover thousands of files. Do the more expensive GuessIt
# release parsing and configured provider hashes only for an explicit lookup.
_EPISODE = re.compile(r'(?:^|[ ._\[(\-])(?:s(\d{1,2})[ ._\-]*e(\d{1,3})|(\d{1,2})x(\d{1,3}))(?!\d)', re.I)
_SEASON = re.compile(r'(?:season|s)[ ._\-]*(\d{1,2})', re.I)
_NUMBER = re.compile(r'^(?:e(?:p(?:isode)?)?[ ._\-]*)?(\d{1,3})(?!\d)', re.I)
_YEAR = re.compile(r'[ ._\[(\-]((?:18|19|20)\d{2})(?=$|[ ._\])\-])')
_RELEASE = re.compile(
    r'[ ._\[(\-](?:\d{3,4}[ip]|[xh]\.?26[45]|hevc|av1|web[ ._\-]?(?:dl|rip)|blu[ ._\-]?ray|'
    r'b[dr]rip|dvd[ ._\-]?rip|remux|hdtv|uhd|hdr(?:10)?)(?=$|[ ._\])\-])', re.I)
_IDENTIFIER = re.compile(r'[\[{](?:imdb(?:id)?[- =](tt\d{5,12})|tmdb(?:id)?[- =](\d{1,12}))[\]}]', re.I)


def identify(path: Path) -> dict:
    """Infer a display title and ordinary season/episode numbering without I/O."""
    name = path.stem
    result = {'kind': 'movie'}
    marker = _EPISODE.search(name)
    season_dir = _SEASON.fullmatch(path.parent.name)
    if marker:
        season, episode = marker[1] or marker[3], marker[2] or marker[4]
        name = name[:marker.start()]
        result.update(kind='episode', season=int(season), episode=int(episode))
    elif season_dir and (number := _NUMBER.match(name)):
        result.update(kind='episode', season=int(season_dir[1]), episode=int(number[1]))
        name = ''
    if result['kind'] == 'episode' and not name.strip(' ._-'):
        name = path.parent.parent.name if season_dir else path.parent.name
    name = _IDENTIFIER.sub('', name)
    name = _RELEASE.split(name, 1)[0]
    years = list(_YEAR.finditer(name))
    if years and name[:years[-1].start()].strip(' ._-'):
        result['year'] = int(years[-1][1])
        name = name[:years[-1].start()]
    result['title'] = re.sub(r'[\s._]+', ' ', name).strip(' -') or path.stem
    return result


# Provider objects (including URLs and provider-specific IDs) never cross the API
# boundary. Keep this cache separate from managed-title download handles.
@dataclass(frozen=True)
class _Choice:
    identity: tuple
    language: str
    kind: str
    subtitle: object
    expires: float


_choices = OrderedDict()
_lock = Lock()
_LIFETIME = 600
_CAPACITY = 512
_MAX_RESULTS = 100
_EXPIRED = 'This choice is no longer available for that video and language. Search again.'


def _identity(path):
    from desktop.organizer import _link

    try:
        info = path.lstat()
        if path.is_absolute() and stat.S_ISREG(info.st_mode) and not _link(info) and path.resolve(strict=True) == path:
            return path, info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns
    except (OSError, RuntimeError):
        pass
    raise FolderSourceError('The video is no longer available. Scan the folder again.')


def _remember(matches, identity, language, kind):
    with _lock:
        now = monotonic()
        while _choices and next(iter(_choices.values())).expires <= now:
            _choices.popitem(last=False)
        for row, subtitle in matches:
            token = secrets.token_urlsafe(32)
            _choices[token] = _Choice(identity, language, kind, subtitle, now + _LIFETIME)
            row['token'] = token
        while len(_choices) > _CAPACITY:
            _choices.popitem(last=False)
    return [row for row, _ in matches]


def _take(token, identity, language):
    with _lock:
        choice = _choices.get(token) if isinstance(token, str) else None
        if not choice or choice.expires <= monotonic() or choice.identity != identity or choice.language != language:
            raise FolderSourceError(_EXPIRED)
        return _choices.pop(token)


def _providers():
    from app.get_providers import get_providers

    # An online lookup must never extract or transmit audio. These providers
    # perform other operations and BSPlayer is retired.
    return set(get_providers() or ()) - {'embeddedsubtitles', 'whisperai', 'bsplayer'}


def _languages(language):
    from desktop.organizer import LANGUAGES
    from subzero.language import Language

    if not isinstance(language, str) or language not in LANGUAGES:
        raise FolderSourceError('Choose a supported subtitle language.')
    target = Language.fromalpha2(language)
    return {Language.rebuild(target, hi=hi, forced=forced)
            for hi in (False, True) for forced in (False, True)}


def _ids(name):
    imdb, tmdb = None, None
    for tt, number in _IDENTIFIER.findall(name):
        if tt:
            imdb = tt.lower()
        if number:
            tmdb = int(number)
    return imdb, tmdb


def _video(path, kind, providers):
    from app.config import settings
    from subzero.video import parse_video

    info = identify(path)
    if kind == 'episode' and info['kind'] != 'episode':
        raise FolderSourceError('Cannot identify the season and episode. Use a name like Show.S01E02.mkv.')
    # Keep the absolute NAS path out of provider requests. Only the local hash
    # calculation needs access to the actual video.
    video = parse_video(path.name, hints={'type': kind}, dry_run=True, providers=providers,
                        hash_from=str(path), skip_hashing=settings.general.skip_hashing)
    if kind == 'episode':
        video.series = info['title']
        video.season = info['season']
        video.episode = info['episode']
        video.is_special = video.season == 0
    elif info['kind'] == 'movie':
        video.title = info['title']
    if 'year' in info:
        video.year = info['year']
        if kind == 'episode':
            video.original_series = False
    # Optional local tags help providers that require IDs. A series directory
    # identifies the show, while an episode filename may carry an episode ID.
    if kind == 'episode':
        directory = path.parent.parent if _SEASON.fullmatch(path.parent.name) else path.parent
        video.series_imdb_id, video.series_tmdb_id = _ids(directory.name)
        video.imdb_id, video.tmdb_id = _ids(path.stem)
    else:
        video.imdb_id, video.tmdb_id = _ids(path.parent.name + '/' + path.stem)
    return video


def _flags(subtitle):
    return bool(subtitle.language.hi or subtitle.hearing_impaired), bool(subtitle.language.forced)


def _result(subtitle, video, kind):
    from subliminal_patch.score import compute_score, MAX_SCORES

    matches = set(subtitle.matches or subtitle.get_matches(video))
    if kind == 'episode' and not {'series', 'season', 'episode'}.issubset(matches):
        if subtitle.hash_verifiable or 'hash' not in matches:
            return None
    score, _ = compute_score(matches, subtitle, video, hearing_impaired=subtitle.hearing_impaired)
    hi, forced = _flags(subtitle)
    release = ' '.join((subtitle.release_info or '').split())[:512]
    return dict(provider=subtitle.provider_name, release=release or 'Unspecified release',
                score=min(100, max(0, round(100 * score / MAX_SCORES[kind], 2))), hi=hi, forced=forced)


def search(path: Path, language: str, kind: str) -> list[dict]:
    """Return display metadata and single-use handles for the requested video."""
    from .pool import _init_pool

    if kind not in ('movie', 'episode'):
        raise FolderSourceError('Choose a movie or episode.')
    identity = _identity(path)
    try:
        languages = _languages(language)
        providers = _providers()
        if not providers:
            raise FolderSourceError('No download sources available. Check Settings → Providers and provider limits.')
        video = _video(path, kind, providers)
        with _init_pool('series' if kind == 'episode' else 'movie', providers=providers) as pool:
            candidates = pool.list_subtitles(video, languages)
            if not candidates and pool.discarded_providers:
                raise FolderSourceError('A source failed to respond. Check provider status and try again.')
        matches = []
        for subtitle in candidates:
            try:
                if subtitle.provider_name not in providers or subtitle.language not in languages:
                    continue
                # SubDL can include paid translation jobs in the same list as downloads.
                if getattr(subtitle, 'is_ai_translation', False):
                    continue
                row = _result(subtitle, video, kind)
            except Exception:
                # One bad provider release should not hide usable results from others.
                logging.debug('Could not score a folder subtitle candidate')
                continue
            if row:
                matches.append((row, subtitle))
        matches.sort(key=lambda pair: pair[0]['score'], reverse=True)
        return _remember(matches[:_MAX_RESULTS], identity, language, kind)
    except FolderSourceError:
        raise
    except Exception as exc:
        logging.warning('Folder subtitle search failed (%s)', type(exc).__name__)
        raise FolderSourceError('Search failed. Check your sources and the video filename.') from None


def _srt(subtitle):
    import pysrt
    from desktop.organizer import MAX_BYTES

    if not subtitle.content or len(subtitle.content) > MAX_BYTES:
        raise ValueError
    text = subtitle.text.lstrip('\ufeff').replace('\r\n', '\n').replace('\r', '\n')
    cues = pysrt.from_string(text, error_handling=pysrt.ERROR_RAISE)
    if not cues or not any(cue.text.strip() and cue.end > cue.start for cue in cues):
        raise ValueError
    data = text.encode('utf-8')
    if len(data) > MAX_BYTES or b'\x00' in data:
        raise ValueError
    return data


def download(path: Path, language: str, token: str) -> tuple[bytes, bool, bool]:
    """Return validated UTF-8 SRT and the provider's HI and forced flags."""
    from .pool import _init_pool

    choice = _take(token, _identity(path), language)
    subtitle = choice.subtitle
    provider = subtitle.provider_name
    try:
        if provider not in _providers():
            raise FolderSourceError('This source is disabled or temporarily unavailable. Search again later.')
        subtitle.use_original_format = False
        with _init_pool('series' if choice.kind == 'episode' else 'movie', providers=[provider]) as pool:
            if not pool.download_subtitle(subtitle):
                raise FolderSourceError('Could not download a valid subtitle. Search again for another release.')
        if subtitle.language not in _languages(language) or _identity(path) != choice.identity:
            raise FolderSourceError(_EXPIRED)
        return _srt(subtitle), *_flags(subtitle)
    except FolderSourceError:
        raise
    except Exception as exc:
        logging.warning('Folder subtitle download failed (%s)', type(exc).__name__)
        raise FolderSourceError('Could not download a valid SRT. Search again for another release.') from None
