from threading import Event
import time
from unittest.mock import patch

import pytest

from desktop.library import Track
from utilities.collection import Collection, collection_folder, collection_options


@pytest.fixture
def root(tmp_path, monkeypatch):
    folder = tmp_path / 'media'
    folder.mkdir()
    monkeypatch.setenv('SUBLEXARR_MEDIA_ROOT', str(folder))
    return folder


def finish(job):
    deadline = time.monotonic() + 5
    while job.snapshot()['status'] == 'scanning' and time.monotonic() < deadline:
        time.sleep(0.01)
    return job.snapshot()


def test_folder_inventory_is_read_only_and_keeps_manager_ids_out(root):
    movie = root / 'Movies' / 'Film'
    movie.mkdir(parents=True)
    (movie / 'Subs').mkdir()
    (movie / 'Film.mkv').write_bytes(b'video')
    (movie / 'Subs' / 'English.srt').write_text('English')
    (movie / 'Film.sl.sdh.vtt').write_text('Slovenian')
    (movie / 'Film.fr.forced.srt').write_text('French')
    (movie / 'Film.es.srt').touch()
    (movie / 'poster.jpg').write_bytes(b'\xff\xd8\xffimage')
    (root / 'Movies' / 'samples').mkdir()
    (root / 'Movies' / 'samples' / 'Sample.mp4').touch()
    (root / 'Show.S01E02.mp4').touch()
    assert collection_options()['folders'] == ['Movies']
    before = {f: f.read_bytes() for f in root.rglob('*') if f.is_file()}
    job = Collection()
    with patch('utilities.collection.probe', side_effect=AssertionError):
        assert job.start('Movies', True, False)
        result = finish(job)
    assert result['status'] == 'complete'
    row, = result['items']
    assert {k: v for k, v in row.items() if k != 'tracks'} == dict(
        path='Film/Film.mkv', title='Film', kind='movie', poster=True, sidecars=['en', 'sl'],
        embedded=[], issue=None, ambiguous=False, writable=True)
    assert {(t['language'], t['hi'], t['forced']) for t in row['tracks']} == {
        ('en', False, False), ('sl', True, False), ('fr', False, True)}
    assert job.poster(result['id'], 0) == (b'\xff\xd8\xffimage', 'image/jpeg')
    assert not job.poster('wrong', 0)
    assert job.start('', False, False)
    episode, = finish(job)['items']
    assert (episode['kind'], episode['title'], episode['season'], episode['episode']) == ('episode', 'Show', 1, 2)
    assert not job.poster(result['id'], 0)
    assert before == {f: f.read_bytes() for f in root.rglob('*') if f.is_file()}


def test_paths_and_symlinks_cannot_escape_mount(root):
    outside = root.parent / 'other'
    outside.mkdir()
    (outside / 'Private.mkv').touch()
    (root / 'link').symlink_to(outside, target_is_directory=True)
    (root / 'file.mkv').symlink_to(outside / 'Private.mkv')
    for bad in ['../other', str(outside), 'link', '..\\other', 'missing', '/']:
        with pytest.raises((OSError, ValueError)):
            collection_folder(bad)
    assert collection_options()['folders'] == []
    job = Collection()
    assert job.start('', True, False)
    assert not finish(job)['items']


def test_unknown_language_and_unreadable_headers_are_not_reported_as_missing(root):
    for name in ['Film', 'Show.S02E03']:
        (root / (name + '.mkv')).touch()
    (root / 'Film.srt').write_text('no language')
    job = Collection()
    with patch('utilities.collection.probe', side_effect=[
            [Track('de', 'srt'), Track('fr', 'srt', partial=True)], ValueError()]):
        job.start('', True, True)
        film, show = finish(job)['items']
    assert film['embedded'] == ['de'] and film['sidecars'] == ['und']
    assert show['issue'] and not show['embedded']


def test_duplicate_names_and_non_image_posters(root):
    (root / 'Film.mp4').touch()
    (root / 'Film.mkv').touch()
    (root / 'poster.jpg').write_text('wrong type')
    job = Collection()
    job.start('', True, False)
    result = finish(job)
    assert all(row['issue'] for row in result['items'])
    assert not job.poster(result['id'], 1)
    (root / 'poster.jpg').unlink()
    (root / 'poster.jpg').symlink_to(root.parent / 'outside.jpg')
    (root.parent / 'outside.jpg').write_bytes(b'\xff\xd8\xffoutside')
    assert not job.poster(result['id'], 1)


def test_one_scan_at_a_time_and_cooperative_cancellation(root):
    (root / 'Test.mp4').touch()
    entered, resume = Event(), Event()

    def hold(_):
        entered.set()
        resume.wait(3)
        return []

    job = Collection()
    with patch('utilities.collection.probe', side_effect=hold):
        job.start('', True, True)
        assert entered.wait(2)
        assert not job.start('', True, True)
        job.stop('stale')
        assert not job.cancel.is_set()
        job.stop(job.snapshot()['id'])
        resume.set()
        assert finish(job)['status'] == 'cancelled'
    assert 'items' not in job.snapshot()


def test_unavailable_mount_is_actionable_without_opening_other_directories(root, monkeypatch):
    monkeypatch.setenv('SUBLEXARR_MEDIA_ROOT', str(root / 'missing'))
    assert not collection_options()['available']
    with pytest.raises(ValueError):
        Collection().start('', True, False)


def test_folder_api_auth_validation_and_no_manager_requirement(api_client, api_key, root):
    (root / 'Film.mkv').touch()
    (root / 'Film.eng.srt').write_text('English')
    endpoint = '/api/files/collection'
    params = dict(folder='', recursive=True, embedded=False)
    headers = {'X-API-KEY': api_key}
    for path in [endpoint, endpoint + '/options']:
        assert api_client.get(path).status_code == 401
    assert api_client.post(endpoint, json=params).status_code == 401
    assert api_client.delete(endpoint).status_code == 401
    assert api_client.post(endpoint, headers=headers, json={**params, 'folder': '..'}).status_code == 400
    assert api_client.post(endpoint, headers=headers, json={**params, 'embedded': 'false'}).status_code == 400
    job = Collection()
    with patch('api.files.collection.collection', job):
        assert api_client.post(endpoint, headers=headers, json=params).status_code == 202
        assert finish(job)['status'] == 'complete'
        response = api_client.get(endpoint, headers=headers)
        assert response.headers['Cache-Control'] == 'no-store'
        assert response.get_json()['items'][0]['sidecars'] == ['en']
        assert api_client.delete(endpoint, headers=headers).status_code == 204


def test_folder_action_routes_require_authentication(api_client):
    route = '/api/files/collection/'
    for action in ('actions', 'libraries', 'output', 'export'):
        assert api_client.post(route + action, json={}).status_code == 401
    assert api_client.delete(route + 'libraries?id=test').status_code == 401
    assert api_client.get(route + 'jobs/1').status_code == 401


@pytest.fixture
def saved_library(api_client, api_key, root, monkeypatch):
    from utilities.folder_libraries import libraries

    monkeypatch.setattr(libraries, 'path', root.parent / 'state' / 'libraries.json')
    monkeypatch.setattr(libraries, 'scanners', {})
    monkeypatch.setattr(libraries, 'last', {})
    headers = {'X-API-KEY': api_key}
    endpoint = '/api/files/collection'
    (root / 'Film.2025.mkv').write_bytes(b'film')
    (root / 'Film.2025.en.srt').write_text('1\n00:00:00,000 --> 00:00:02,000\nHello!\n')
    body = dict(name='Cinema', hours=24, recursive=True, embedded=False, folder='', profileId=11)
    profile = dict(profileId=11, name='Both', preferTranslation=True, items=[{'language': 'en'}, {'language': 'sl'}])
    with patch('app.database.get_profiles_list', return_value=profile), patch('app.database.get_profile_cutoff', return_value=None):
        response = api_client.post(endpoint + '/libraries', json=body, headers=headers)
        assert response.status_code == 200
        key = response.get_json()['id']
        options = api_client.get(endpoint + '/options', headers=headers).get_json()
        assert options['libraries'] == [dict(body, id=key)]
        url = endpoint + '?library=' + key
        assert api_client.post(url, headers=headers).status_code == 202
        scan = finish(libraries.scanner(key))
    assert scan['status'] == 'complete'
    video, = scan['items']
    assert scan['preferTranslation'] and scan['profileName'] == 'Both'
    assert video['wanted'] == ['sl']
    assert video['year'] == 2025
    assert video['title'] == 'Film'
    return headers, url, dict(scanId=scan['id'], index=0, language='sl')


def test_folder_profile_and_safe_upload_lifecycle(api_client, root, saved_library):
    headers, url, item = saved_library
    endpoint = '/api/files/collection/'
    upload = dict(item, action='upload', text='WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nŽivjo!\n', format='vtt')
    for invalid in [dict(index=True), dict(index=1), dict(language='../target'), dict(format='exe'),
                    dict(text='no timing'), dict(forced='no'), dict(scanId='stale'), dict(language=[])]:
        assert api_client.post(endpoint + 'actions', json={**upload, **invalid}, headers=headers).status_code == 400
    response = api_client.post(endpoint + 'actions', json=upload, headers=headers)
    assert response.status_code == 200
    preview = response.get_json()['preview']
    assert preview['cues'] == 1 and preview['sample'] == 'Živjo!'
    assert preview['filename'] == 'Film.2025.sl.srt'
    confirmation = dict(token=preview['token'], filename='../other.srt')
    export = api_client.post(endpoint + 'export', json=confirmation, headers=headers)
    assert 'Živjo!' in export.data.decode('utf-8')
    assert export.headers['Cache-Control'] == 'no-store'
    target = root / preview['filename']
    assert not target.exists()
    assert api_client.post(endpoint + 'output', json=confirmation, headers=headers).status_code == 201
    assert api_client.post(endpoint + 'output', json=confirmation, headers=headers).status_code == 409
    updated = api_client.get(url, headers=headers).get_json()
    assert updated['items'][0]['wanted'] == []
    key = url.split('=')[-1]
    assert api_client.delete(endpoint + 'libraries?id=' + key, headers=headers).status_code == 204
    assert api_client.get(url, headers=headers).status_code == 404
    assert target.read_bytes() == export.data
    assert not (root.parent / 'other.srt').exists()


def test_folder_provider_choices_and_job_results_are_scoped(api_client, root, saved_library):
    from app.jobs_queue import jobs_queue
    from utilities import folder_actions

    headers, _, item = saved_library
    endpoint = '/api/files/collection/'
    def action(**params):
        return api_client.post(endpoint + 'actions', json={**item, **params}, headers=headers)

    video = root / 'Film.2025.mkv'
    with patch('subtitles.folder_sources.search', return_value=[{'token': 'choice'}]) as search:
        assert action(action='search', kind='movie').get_json()['results'] == [{'token': 'choice'}]
        search.assert_called_once_with(video, 'sl', 'movie')
    with patch('subtitles.folder_sources.download', return_value=(
            b'1\n00:00:00,000 --> 00:00:01,000\nTest\n', True, False)) as download:
        preview = action(action='download', token='choice').get_json()['preview']
        assert preview['filename'] == 'Film.2025.sl.sdh.srt'
        download.assert_called_once_with(video, 'sl', 'choice')
    with patch.object(jobs_queue, 'feed_jobs_pending_queue', return_value=42) as queue:
        assert action(action='translate', language='en', target='sl', track=0, service='wrong').status_code == 400
        assert action(action='convert', language='sl', track=0).status_code == 400
        assert action(action='sync', language='en', track=-1).status_code == 400
        queue.assert_not_called()
        assert action(action='convert', language='en', track=0).get_json() == {'job': 42}
        kwargs = queue.call_args.kwargs
        assert kwargs['module'] == 'utilities.folder_actions'
        assert kwargs['is_cancellable']
        token = folder_actions.process(**kwargs['kwargs'], job_id=42)
    job = dict(status='completed', progress_value=1, progress_max=1, job_returned_value=token, **kwargs)
    with patch.object(jobs_queue, 'list_jobs_from_queue', return_value=[job]):
        response = api_client.get(endpoint + 'jobs/42', headers=headers)
        assert response.status_code == 200
        assert response.get_json()['preview']['exists']
        assert 'kwargs' not in response.get_json()
        job['module'] = 'another.module'
        assert api_client.get(endpoint + 'jobs/42', headers=headers).status_code == 404


def test_season_artwork_falls_back_to_series_inside_the_selected_folder_only(root):
    season = root / 'Navigator' / 'Season 1'
    season.mkdir(parents=True)
    (season / 'Navigator.S01E01.mkv').touch()
    (season.parent / 'poster.jpg').write_bytes(b'\xff\xd8\xffseries')
    job = Collection()
    assert job.start('Navigator', True, False)
    assert job.poster(finish(job)['id'], 0)[0] == b'\xff\xd8\xffseries'
    (season.parent / 'season01-poster.jpg').write_bytes(b'\xff\xd8\xffseason')
    assert job.start('Navigator', True, False)
    assert job.poster(finish(job)['id'], 0)[0] == b'\xff\xd8\xffseason'
    assert job.start('Navigator/Season 1', True, False)
    assert not finish(job)['items'][0]['poster']
