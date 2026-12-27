"""Offline standalone searches through the app's provider pool, with a stubbed service."""
from collections import OrderedDict
from pathlib import Path
from types import SimpleNamespace

import pytest

from app import get_providers
from subtitles import folder_sources as sources, pool
from subliminal_patch.extensions import provider_registry
from subliminal_patch.providers.titlovi import TitloviSubtitle
from subzero.language import Language


@pytest.mark.parametrize(('filename', 'metadata'), [
    ('The.Long.Film.2021.1080p.WEB-DL.mkv', dict(title='The Long Film', year=2021, kind='movie')),
    ('1917.2019.bluray.mp4', dict(title='1917', year=2019, kind='movie')),
    ('Blade Runner 2049 (2017) [tmdb-335984].mkv', dict(title='Blade Runner 2049', year=2017, kind='movie')),
    ('A_Film.HDR.mkv', dict(title='A Film', kind='movie')),
    ('Show.S01E02.1080p.mkv', dict(title='Show', kind='episode', season=1, episode=2)),
    ('Show - 2x09 - Arrival.avi', dict(title='Show', kind='episode', season=2, episode=9)),
    ('Show/Season 00/S00E01.mkv', dict(title='Show', kind='episode', season=0, episode=1)),
    ('Show (2024)/Season 2/E03 - Arrival.mkv', dict(title='Show', year=2024, kind='episode', season=2, episode=3)),
])
def test_identify_without_io(filename, metadata):
    assert sources.identify(Path(filename)) == metadata


SRT = '1\n00:00:00,000 --> 00:00:01,000\nŽivjo!\n\n'


def release(sid=1, *, title='Demo', year=2021, season=None, episode=None, language='slv', hi=False, forced=False):
    name = f'{title}.S{season:02}E{episode:02}' if season else f'{title}.{year}'
    return TitloviSubtitle(
        Language(language, hi=hi, forced=forced), 'https://example.invalid/secret', sid, name,
        title, season=season, episode=episode, year=year, rating=1, download_count=1,
    )


@pytest.fixture
def offline(monkeypatch, tmp_path):
    path = tmp_path / 'Demo.2021.mkv'
    path.write_bytes(b'fake video')
    state = SimpleNamespace(path=path, enabled=['titlovi'], candidates=[release()], searches=[],
                            downloads=[], content=SRT.encode('utf-8'))

    class OfflineProvider:
        languages = {Language('slv'), Language('eng')}

        @classmethod
        def check(cls, video):
            return True

        def initialize(self):
            pass

        def terminate(self):
            pass

        def list_subtitles(self, video, languages):
            state.searches.append((video, languages))
            return state.candidates

        def download_subtitle(self, subtitle):
            state.downloads.append(subtitle)
            subtitle.content = state.content

    monkeypatch.setattr(sources, '_choices', OrderedDict())
    monkeypatch.setattr(get_providers, 'get_providers', lambda: state.enabled)
    monkeypatch.setitem(provider_registry.providers, 'titlovi', OfflineProvider)
    monkeypatch.setattr(pool, 'get_providers_auth', lambda: {})
    monkeypatch.setattr(pool, 'provider_throttle', None)
    return state


def test_movie_search_download_and_replay(offline):
    offline.enabled += ['embeddedsubtitles', 'whisperai', 'bsplayer']
    offline.candidates = [
        release(1, year=2020), release(2, language='eng'), release(3, hi=True, forced=True),
    ]
    rows = sources.search(offline.path, 'sl', 'movie')
    assert len(rows) == 2
    assert 0 <= rows[1]['score'] < rows[0]['score'] <= 100
    assert rows[0] == dict(provider='titlovi', score=rows[0]['score'], release='Demo.2021', hi=True,
                           forced=True, token=rows[0]['token'])
    assert rows[0]['token'] != rows[1]['token']
    assert 'secret' not in str(rows)
    [(video, languages)] = offline.searches
    assert video.name == offline.path.name
    assert (video.title, video.year) == ('Demo', 2021)
    assert languages == {Language('slv')}
    token = rows[0]['token']
    assert sources.download(offline.path, 'sl', token) == (SRT.encode(), True, True)
    with pytest.raises(sources.FolderSourceError):
        sources.download(offline.path, 'sl', token)
    assert offline.downloads == [offline.candidates[2]]
    assert list(offline.path.parent.iterdir()) == [offline.path]
    assert offline.path.read_bytes() == b'fake video'


@pytest.mark.parametrize('name', ['Demo.S02E03.mkv', 'Demo/Season 2/E03 - Arrival.mkv'])
def test_episode_requires_correct_show_and_number(offline, name):
    path = offline.path.parent / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.touch()
    offline.candidates = [
        release(1, season=2, episode=3), release(2, season=2, episode=1),
        release(3, season=2, episode=3, title='Different'),
    ]
    [row] = sources.search(path, 'sl', 'episode')
    assert row['release'] == 'Demo.S02E03'
    video, _ = offline.searches[0]
    assert (video.series, video.season, video.episode) == ('Demo', 2, 3)
    assert sources.download(path, 'sl', row['token']) == (SRT.encode(), False, False)


def test_token_checks_before_download(offline, tmp_path):
    [row] = sources.search(offline.path, 'sl', 'movie')
    other = tmp_path / 'Other.mkv'
    other.touch()
    for path, lang, token in [(other, 'sl', row['token']), (offline.path, 'en', row['token']),
                              (offline.path, 'sl', 'https://example.invalid/'), (offline.path, 'sl', {})]:
        with pytest.raises(sources.FolderSourceError):
            sources.download(path, lang, token)
    offline.path.write_bytes(b'a different video')
    with pytest.raises(sources.FolderSourceError):
        sources.download(offline.path, 'sl', row['token'])
    assert not offline.downloads


def test_expiration_eviction_and_disabled_source(offline, monkeypatch):
    monkeypatch.setattr(sources, '_CAPACITY', 1)
    monkeypatch.setattr(sources, 'monotonic', lambda: 10)
    [old] = sources.search(offline.path, 'sl', 'movie')
    [new] = sources.search(offline.path, 'sl', 'movie')
    with pytest.raises(sources.FolderSourceError):
        sources.download(offline.path, 'sl', old['token'])
    monkeypatch.setattr(sources, 'monotonic', lambda: 10 + sources._LIFETIME)
    with pytest.raises(sources.FolderSourceError):
        sources.download(offline.path, 'sl', new['token'])
    [choice] = sources.search(offline.path, 'sl', 'movie')
    offline.enabled = []
    with pytest.raises(sources.FolderSourceError, match='disabled'):
        sources.download(offline.path, 'sl', choice['token'])
    assert not offline.downloads


@pytest.mark.parametrize('payload', [b'', b'<html>login required</html>', SRT.replace('!', '\x00').encode()])
def test_reject_invalid_subtitles(offline, payload):
    offline.content = payload
    [choice] = sources.search(offline.path, 'sl', 'movie')
    with pytest.raises(sources.FolderSourceError):
        sources.download(offline.path, 'sl', choice['token'])


def test_unavailable_sources_and_invalid_inputs(offline, monkeypatch):
    for language, kind in [('xx', 'movie'), ('sl', 'episode'), ('en', 'invalid')]:
        with pytest.raises(sources.FolderSourceError):
            sources.search(offline.path, language, kind)
    offline.enabled = ['whisperai', 'embeddedsubtitles', 'bsplayer']
    with pytest.raises(sources.FolderSourceError, match='No download sources'):
        sources.search(offline.path, 'sl', 'movie')

    def unavailable():
        raise RuntimeError('private credentials')

    monkeypatch.setattr(get_providers, 'get_providers', unavailable)
    with pytest.raises(sources.FolderSourceError) as err:
        sources.search(offline.path, 'sl', 'movie')
    assert 'private credentials' not in str(err.value)
    assert not offline.searches


def test_local_id_tags_do_not_require_manager_lookup(offline, tmp_path):
    movie = tmp_path / 'Demo (2021) {imdb-tt0133093}' / 'Demo (2021) [tmdbid-123].mkv'
    episode = tmp_path / 'Demo [imdb-tt0102030] {tmdb-456}' / 'Season 02' / 'S02E03 [imdb-tt0102033].mkv'
    offline.candidates = []
    for path, kind in [(movie, 'movie'), (episode, 'episode')]:
        path.parent.mkdir(parents=True)
        path.touch()
        assert sources.search(path, 'sl', kind) == []
    (film, _), (show, _) = offline.searches
    assert (film.title, film.imdb_id, film.tmdb_id) == ('Demo', 'tt0133093', 123)
    assert (show.series, show.series_imdb_id, show.series_tmdb_id) == ('Demo', 'tt0102030', 456)
    assert show.imdb_id == 'tt0102033'


def test_skip_on_demand_translations(offline):
    offline.candidates[0].is_ai_translation = True
    assert sources.search(offline.path, 'sl', 'movie') == []
    assert not offline.downloads


def test_reject_shortcuts_and_deleted_files(offline, tmp_path):
    link = tmp_path / 'Shortcut.mkv'
    link.symlink_to(offline.path)
    with pytest.raises(sources.FolderSourceError):
        sources.search(link, 'sl', 'movie')
    offline.path.unlink()
    with pytest.raises(sources.FolderSourceError):
        sources.search(offline.path, 'sl', 'movie')
    assert not offline.searches


def test_normalizes_text_and_rejects_oversized_downloads(offline, monkeypatch):
    offline.content = SRT.replace('\n', '\r\n').encode('cp1250')
    offline.candidates[0].encoding = 'cp1250'
    [choice] = sources.search(offline.path, 'sl', 'movie')
    assert sources.download(offline.path, 'sl', choice['token']) == (SRT.encode(), False, False)
    monkeypatch.setattr('desktop.organizer.MAX_BYTES', len(SRT.encode()) - 1)
    offline.candidates = [release()]
    offline.content = SRT.encode()
    [choice] = sources.search(offline.path, 'sl', 'movie')
    with pytest.raises(sources.FolderSourceError):
        sources.download(offline.path, 'sl', choice['token'])


def test_opensubtitles_title_lookup_and_download(monkeypatch, offline, requests_mock):
    """Exercise a real provider with synthetic API responses, without a manager ID."""
    from dogpile.cache import make_region
    from subliminal_patch.providers import opensubtitlescom as oscom

    offline.enabled = ['opensubtitlescom']
    auth = dict(username='test', password='example', api_key='sample')
    monkeypatch.setattr(pool, 'get_providers_auth', lambda: {'opensubtitlescom': auth})
    monkeypatch.setattr(oscom, 'region', make_region().configure('dogpile.cache.memory'))
    # Bypass the application-wide decorator cache for the actual title query.
    provider = oscom.OpenSubtitlesComProvider
    monkeypatch.setattr(provider, 'search_titles', provider.search_titles.original)
    api = 'https://api.opensubtitles.com/api/v1/'
    link = 'https://files.example.invalid/sample'
    requests_mock.post(api + 'login', json=dict(token='example', base_url=oscom.API_HOST))
    requests_mock.get(api + 'features', json=dict(data=[dict(id='123', attributes=dict(title='Demo', year=2021))]))
    attributes = dict(
        foreign_parts_only=False, hearing_impaired=True, language='sl', release='Demo.2021',
        files=[dict(file_id=45)], uploader=dict(name='Uploader'), url='https://example.invalid/details',
        feature_details=dict(movie_name='Demo', year=2021),
    )
    requests_mock.get(api + 'subtitles', json=dict(data=[dict(attributes=attributes)]))
    requests_mock.post(api + 'download', json=dict(link=link))
    requests_mock.get(link, content=SRT.encode())

    [row] = sources.search(offline.path, 'sl', 'movie')
    assert row['provider'] == 'opensubtitlescom'
    assert requests_mock.request_history[1].qs == {'query': ['demo']}
    assert requests_mock.last_request.qs['id'] == ['123']
    assert requests_mock.last_request.qs['languages'] == ['sl']
    assert sources.download(offline.path, 'sl', row['token']) == (SRT.encode(), True, False)
    assert requests_mock.request_history[3].json()['file_id'] == 45
    assert 'Api-Key' not in requests_mock.last_request.headers
