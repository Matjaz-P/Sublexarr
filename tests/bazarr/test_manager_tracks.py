"""Embedded subtitle discovery in a manager library, with no external service."""

from types import SimpleNamespace
import shutil
import subprocess

import pytest

from api import utils
from api.subtitles import inspect_tracks
from app import database as db
from app.config import settings
from desktop.library import Track
from subtitles.indexer import movies, series
from utilities import video_analyzer


@pytest.mark.parametrize('key', ['radarrId', 'sonarrEpisodeId'])
def test_unprofiled_items_keep_embedded_tracks_and_profile_filter_can_be_revealed(key, monkeypatch):
    monkeypatch.setattr(settings.general, 'embedded_subs_show_desired', True)
    monkeypatch.setattr(utils, 'get_desired_languages', lambda profile: ['sl'])
    monkeypatch.setattr(utils, 'get_language_equals', lambda: [])
    en = {'code2': 'en', 'name': 'English', 'path': None}
    sl = {'code2': 'sl', 'name': 'Slovenian', 'path': None}
    external = {'code2': 'de', 'name': 'German', 'path': 'movie.de.srt'}
    tracks = [en, sl, external]
    item = utils.postprocess({key: 1, 'profileId': None}, subtitles=tracks)
    assert item['subtitles'] == [en, external, sl]
    item = utils.postprocess({key: 1, 'profileId': 7}, subtitles=tracks)
    assert item['subtitles'] == [external, sl]
    assert item['hidden_subtitles'] == [en]
    monkeypatch.setattr(settings.general, 'embedded_subs_show_desired', False)
    assert utils.postprocess({key: 1, 'profileId': 7}, subtitles=tracks)['subtitles'] == [en, external, sl]


def test_undefined_tag_falls_back_to_label_then_configured_default(monkeypatch):
    monkeypatch.setattr(settings.general, 'default_und_embedded_subtitles_lang', 'sl')
    tracks = [
        dict(id=1, language=SimpleNamespace(alpha3='und'), handler_name='English [SDH]'),
        dict(id=2, language='deu', handler_name='English'),
        dict(id=3, name='English commentary'),
        dict(id=4, name='SubtitleHandler', language=SimpleNamespace(alpha3='und')),
        dict(id=5, name='English', commentary=True),
        dict(id=6, name='English', forced=True),
    ]
    monkeypatch.setattr(video_analyzer, 'parse_video_metadata', lambda *args, **kwargs: {'ffprobe': {'subtitle': tracks}})
    assert [t[:3] for t in video_analyzer.embedded_subs_reader('film', 1)] == [
        [1, 'eng', False], [2, 'deu', False], [4, 'slv', False], [6, 'eng', True],
    ]


def _seed(session, path, kind):
    if kind == 'movie':
        session.add(db.TableMovies(radarrId=7, path=str(path), title='Movie', tmdbId='7', file_size=100))
    else:
        session.add(db.TableShows(sonarrSeriesId=1, path='/tv', title='Show'))
        session.commit()
        session.add(db.TableEpisodes(sonarrEpisodeId=7, sonarrSeriesId=1, path=str(path), season=1,
                                     episode=1, title='Episode', file_size=100))
    session.commit()


@pytest.mark.parametrize('kind', ['movie', 'episode'])
def test_inspection_is_authenticated_and_reads_only_the_mapped_file(
        kind, tmp_path, api_client, api_key, monkeypatch, memory_session):
    _seed(memory_session, '/manager/clip.mkv', kind)
    monkeypatch.setattr(inspect_tracks, 'database', memory_session)
    target = tmp_path / 'clip.mkv'
    monkeypatch.setattr(inspect_tracks.path_mappings, 'path_replace_movie' if kind == 'movie' else 'path_replace',
                        lambda path: str(target))
    endpoint = f'/api/subtitles/inspect/{kind}/7'
    headers = {'X-API-KEY': api_key}
    assert api_client.get(endpoint).status_code == 401
    assert api_client.get(endpoint, headers=headers).get_json()['issue'] == 'unavailable'
    assert api_client.get(endpoint + '0', headers=headers).status_code == 404
    target.write_bytes(b'local video')
    monkeypatch.setattr(settings.general, 'use_embedded_subs', True)
    monkeypatch.setattr(settings.general, 'ignore_pgs_subs', True)

    def fake_probe(handle):
        assert handle.read() == b'local video'
        return [Track('en', 'pgssub', 1), Track('und', 'subrip', 2, partial=True)]

    monkeypatch.setattr(inspect_tracks, 'probe', fake_probe)
    response = api_client.get(endpoint + '?path=/untrusted', headers=headers)
    assert response.headers['Cache-Control'] == 'no-store'
    result = response.get_json()
    assert result['path'] == str(target) and result['issue'] is None
    assert result['tracks'][0]['language'] == 'English'
    assert result['tracks'][0]['bitmap'] and result['tracks'][0]['ignored']
    assert result['tracks'][1]['language'] == 'Unknown' and result['tracks'][1]['partial']
    assert target.read_bytes() == b'local video'


@pytest.mark.skipif(not shutil.which('ffmpeg') or not shutil.which('ffprobe'), reason='requires FFmpeg')
@pytest.mark.parametrize('kind,ext,codec', [('movie', 'mp4', 'mov_text'), ('episode', 'mkv', 'ass')])
def test_real_english_track_reaches_the_index(tmp_path, memory_session, monkeypatch, kind, ext, codec):
    video = tmp_path / ('clip.' + ext)
    source = tmp_path / 'sample.srt'
    source.write_text('1\n00:00:00,000 --> 00:00:00,500\nLocal test\n\n')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=size=64x64:duration=1',
                    '-i', str(source), '-c:v', 'mpeg4', '-threads', '1', '-c:s', codec,
                    '-metadata:s:s:0', 'language=und' if kind == 'movie' else 'language=eng',
                    '-metadata:s:s:0', 'handler_name=English', str(video)], check=True)
    source.unlink()
    _seed(memory_session, video, kind)
    monkeypatch.setattr(settings.general, 'use_embedded_subs', True)
    monkeypatch.setattr(settings.general, 'embedded_subtitles_parser', 'ffprobe')
    monkeypatch.setattr(settings.general, 'default_und_embedded_subtitles_lang', '')
    monkeypatch.setattr(settings.general, 'ignore_ass_subs', False)
    monkeypatch.setattr(db, 'database', memory_session)
    indexer = movies if kind == 'movie' else series
    monkeypatch.setattr(indexer, 'database', memory_session)
    monkeypatch.setattr(indexer, 'list_missing_subtitles_movies' if kind == 'movie' else 'list_missing_subtitles',
                        lambda **kwargs: None)
    if kind == 'movie':
        movies.store_subtitles_movie(7, use_cache=False)
        tracks = db.get_subtitles(radarr_id=7)
    else:
        series.store_subtitles(7, use_cache=False)
        tracks = db.get_subtitles(sonarr_episode_id=7)
    assert [(t['code2'], t['embedded_track_id']) for t in tracks] == [('en', 1)]


@pytest.mark.parametrize('kind,id_field', [('movie', 'radarrid'), ('episode', 'episodeid')])
def test_one_off_search_for_an_unprofiled_title_uses_the_requested_language(
        kind, id_field, tmp_path, api_client, api_key, monkeypatch, memory_session):
    from api.providers import providers_episodes, providers_movies
    from languages import get_languages

    movie = kind == 'movie'
    resource = providers_movies if movie else providers_episodes
    media = tmp_path / 'example.mkv'
    media.write_bytes(b'local video')
    _seed(memory_session, media, kind)
    monkeypatch.setattr(get_languages, 'languages_dict', [{'code2': 'fr', 'code3': 'fra'}])
    monkeypatch.setattr(resource, 'database', memory_session)
    monkeypatch.setattr(resource, 'get_subtitles', lambda **kwargs: [])
    monkeypatch.setattr(resource, 'store_subtitles_movie' if movie else 'store_subtitles', lambda _: None)
    monkeypatch.setattr(resource.path_mappings, 'path_replace_movie' if movie else 'path_replace', lambda path: path)
    monkeypatch.setattr(resource, 'get_providers', lambda: ['example'])
    calls = []

    def search(path, profile_id, providers, scene_name, title, media_type, language=None):
        calls.append((path, profile_id, language))
        return []

    monkeypatch.setattr(resource, 'manual_search', search)
    url = f'/api/providers/{kind}s?{id_field}=7&language='
    headers = {'X-API-KEY': api_key}
    assert api_client.get(url + 'fr-invalid', headers=headers).status_code == 400
    assert not calls
    assert api_client.get(url + 'fr', headers=headers).get_json() == {'data': []}
    assert calls == [(str(media), None, 'fr')]


@pytest.mark.parametrize('metadata,expected', [
    ({'language': 'en_US'}, 'eng'),
    ({'language': 'EN-GB'}, 'eng'),
    ({'language': 'sl-SI'}, 'slv'),
    ({'language': 'pt-BR'}, 'pob'),
    ({'language': 'es-419'}, 'spl'),
    ({'language': 'zh-Hant'}, 'zht'),
    ({'language': 'und', 'handler_name': 'English (US) [SDH]'}, 'eng'),
    ({'handler_name': 'English Closed Captions'}, 'eng'),
    ({'handler_name': 'English Subtitles (Forced Only)'}, 'eng'),
    ({'handler_name': 'Slovenščina'}, 'slv'),
    ({'handler_name': 'sl-SI'}, 'slv'),
    ({'name': 'English / French'}, None),
    ({'name': 'HI'}, None),
    ({'name': 'English', 'handler_name': 'French'}, None),
    ({'name': 'English production notes'}, None),
    ({'language': 'fr', 'handler_name': 'English'}, 'fra'),
    ({'language': 'English', 'handler_name': 'French'}, 'eng'),
])
def test_embedded_language_requires_clear_evidence(metadata, expected):
    assert video_analyzer._subtitle_language(metadata) == expected


def test_trust_title_flags_and_exclude_commentary_from_either_label(monkeypatch):
    tracks = [
        dict(id=1, language='en', name='English', handler_name='English [SDH]'),
        dict(id=2, language='en', name='English', handler_name='Commentary'),
        dict(id=3, language='eng', name='English (Forced)'),
        dict(id=4, language='eng', handler_name='English [CC]'),
    ]
    monkeypatch.setattr(video_analyzer, 'parse_video_metadata', lambda *args, **kwargs: {'ffprobe': {'subtitle': tracks}})
    assert [t[:4] for t in video_analyzer.embedded_subs_reader('film', 1)] == [
        [1, 'eng', False, True], [3, 'eng', True, False], [4, 'eng', False, True],
    ]


@pytest.mark.parametrize('kind', ['movie', 'episode'])
def test_inspection_compares_streams_to_index_and_profile(kind, tmp_path, api_client, api_key, monkeypatch, memory_session):
    video = tmp_path / 'episode.mkv'
    video.write_bytes(b'local sample')
    _seed(memory_session, video, kind)
    memory_session.add(db.TableLanguagesProfiles(profileId=4, name='Slovenian', items='[]'))
    memory_session.commit()
    if kind == 'movie':
        memory_session.query(db.TableMovies).update({'profileId': 4})
        table, keys = db.TableMoviesSubtitles, {'radarrId': 7}
    else:
        memory_session.query(db.TableShows).update({'profileId': 4})
        table, keys = db.TableEpisodesSubtitles, {'sonarrEpisodeId': 7, 'sonarrSeriesId': 1}
    for index, code in [(1, 'en'), (2, 'sl'), (3, 'fr')]:
        memory_session.add(table(**keys, language=code, forced=False, hi=False, embedded_track_id=index))
    memory_session.commit()
    monkeypatch.setattr(inspect_tracks, 'database', memory_session)
    monkeypatch.setattr(inspect_tracks, 'probe', lambda handle: [
        Track('en', 'subrip', 1), Track('sl', 'mov_text', 2), Track('de', 'subrip', 3),
        Track('en', 'pgssub', 4), Track('en', 'dvdsub', 5), Track('en', 'ass', 6),
        Track('und', 'subrip', 7), Track('en', 'subrip', 8, commentary=True), Track('sl', 'subrip', 9),
    ])
    monkeypatch.setattr(utils, 'get_desired_languages', lambda profile: ['sl'] if profile == 4 else [])
    monkeypatch.setattr(utils, 'get_language_equals', lambda: [])
    for setting in ['use_embedded_subs', 'embedded_subs_show_desired', 'ignore_pgs_subs',
                    'ignore_ass_subs', 'ignore_vobsub_subs']:
        monkeypatch.setattr(settings.general, setting, True)
    monkeypatch.setattr(settings.general, 'embedded_subtitles_parser', 'ffprobe')
    monkeypatch.setattr(settings.general, 'default_und_embedded_subtitles_lang', '')

    def inspect():
        response = api_client.get(f'/api/subtitles/inspect/{kind}/7', headers={'X-API-KEY': api_key})
        assert response.status_code == 200
        return response.get_json()

    tracks = inspect()['tracks']
    assert [t['status'] for t in tracks] == [
        'hidden', 'indexed', 'different', 'filtered', 'filtered', 'filtered', 'unknown', 'commentary', 'pending',
    ]
    assert [t['filter'] for t in tracks if t['ignored']] == ['PGS', 'VobSub', 'ASS']
    monkeypatch.setattr(settings.general, 'default_und_embedded_subtitles_lang', 'en')
    assumed = inspect()['tracks'][6]
    assert (assumed['language'], assumed['source']) == ('English', 'default')
    monkeypatch.setattr(settings.general, 'embedded_subtitles_parser', 'mediainfo')
    assert inspect()['tracks'][0]['status'] == 'unverified'
    monkeypatch.setattr(settings.general, 'use_embedded_subs', False)
    result = inspect()
    assert result['issue'] == 'disabled' and result['tracks'][0]['status'] == 'disabled'
    assert memory_session.query(table).count() == 3


@pytest.mark.skipif(not shutil.which('ffmpeg') or not shutil.which('ffprobe'), reason='requires FFmpeg')
def test_real_header_includes_audio_and_handler_qualifiers(tmp_path):
    from desktop.library import probe
    source = tmp_path / 'sample.srt'
    video = tmp_path / 'clip.mp4'
    source.write_text('1\n00:00:00,000 --> 00:00:00,500\nLocal test\n\n')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=size=64x64:duration=1',
                    '-f', 'lavfi', '-i', 'anullsrc=duration=1', '-i', str(source), '-map', '0:v', '-map', '1:a',
                    '-map', '2:s', '-c:v', 'mpeg4', '-threads', '1', '-c:s', 'mov_text',
                    '-metadata:s:a:0', 'language=slv', '-metadata:s:s:0', 'language=und',
                    '-metadata:s:s:0', 'handler_name=English (US) [SDH]', str(video)], check=True)
    audio = set()
    with video.open('rb') as stream:
        tracks = probe(stream, audio_languages=audio)
    assert audio == {'sl'}
    assert [(t.index, t.language, t.language_source, t.sdh, t.partial) for t in tracks] == [
        (2, 'en', 'label', True, False)]
