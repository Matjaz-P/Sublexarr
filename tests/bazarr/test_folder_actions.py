"""Offline folder actions using real scan results and temporary media and configuration folders."""

from collections import OrderedDict
from pathlib import Path
from types import SimpleNamespace
import time
from unittest.mock import Mock

import pytest

from app.config import settings
from app.jobs_queue import JobCanceled, JobFailed, jobs_queue
from desktop.library import Track
from utilities import folder_actions as actions, folder_libraries
from utilities.collection import Collection
from utilities.folder_libraries import Libraries


SRT = '1\n00:00:00,000 --> 00:00:01,000\nŽivjo!\n\n'
VTT = b'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHello!\n\n'
LIBRARY = {'name': 'Movies', 'folder': 'Movies', 'embedded': False, 'recursive': True, 'hours': 6}


@pytest.fixture
def media(tmp_path, monkeypatch):
    folder = tmp_path / 'media' / 'Movies'
    folder.mkdir(parents=True)
    (folder / 'Film.mkv').write_bytes(b'local video')
    (folder / 'Film.en.sdh.vtt').write_bytes(VTT)
    monkeypatch.setenv('SUBLEXARR_MEDIA_ROOT', str(folder.parent))
    monkeypatch.setattr(actions, 'collection', Collection())
    monkeypatch.setattr(actions, 'libraries', Libraries(tmp_path / 'config' / 'libraries.json'))
    monkeypatch.setattr(actions, '_cache', OrderedDict())
    return folder


def _complete(job):
    deadline = time.monotonic() + 5
    while job.snapshot()['status'] == 'scanning' and time.monotonic() < deadline:
        time.sleep(0.01)
    assert job.snapshot()['status'] == 'complete', job.snapshot()
    return job.current_id


@pytest.fixture
def scan_id(media):
    assert actions.collection.start('Movies', True, False)
    return _complete(actions.collection)


def test_preview_exports_utf8_and_only_explicit_save_publishes(media, scan_id):
    snapshot = actions.collection.snapshot()
    result = actions.preview(scan_id, 0, 'sl', SRT.encode('utf-16'), hi=True)
    assert result['sample'] == 'Živjo!' and result['cues'] == 1
    assert result['filename'] == 'Film.sl.sdh.srt' and not result['exists']
    target = media / result['filename']
    export = actions.get_preview(result['token'])
    assert export.filename == target.name and export.payload.decode('utf-8') == SRT
    assert not target.exists()
    assert actions.save_preview(result['token']) == target.name
    assert target.read_bytes() == export.payload
    assert snapshot['items'][0]['sidecars'] == ['en']
    updated = actions.collection.snapshot()['items'][0]
    assert updated['sidecars'] == ['en', 'sl']
    assert updated['tracks'][-1]['hi'] and updated['tracks'][-1]['name'] == target.name
    assert actions.describe(result['token'])['exists']


@pytest.mark.parametrize('occupied', ['file', 'symlink'])
def test_arrival_after_preview_never_overwrites_or_registers_an_existing_file(media, scan_id, occupied):
    result = actions.preview(scan_id, 0, 'fr', SRT.encode())
    target = media / result['filename']
    if occupied == 'file':
        target.write_bytes(b'concurrent arrival')
    else:
        target.symlink_to(media / 'Film.mkv')
    original = target.read_bytes()
    with pytest.raises(FileExistsError):
        actions.save_preview(result['token'])
    assert target.read_bytes() == original
    assert actions.collection.snapshot()['items'][0]['sidecars'] == ['en']
    assert not list(media.glob('*.tmp'))


@pytest.mark.parametrize('data', [
    b'', b'plain text', b'\0' + SRT.encode(), SRT.replace('01,000', '00,000').encode(),
    SRT.replace('Živjo!', '   ').encode(),
])
def test_preview_rejects_invalid_or_untimed_subtitles(scan_id, data):
    with pytest.raises(ValueError):
        actions.preview(scan_id, 0, 'sl', data)
    assert not actions._cache


def test_preview_requires_valid_item_language_and_unexpired_token(media, scan_id, monkeypatch):
    for index, language in [(False, 'sl'), (-1, 'en'), (1, 'fr'), (0, '../sl')]:
        with pytest.raises(ValueError):
            actions.preview(scan_id, index, language, SRT.encode())
    token = actions.preview(scan_id, 0, 'sl', SRT.encode())['token']
    monkeypatch.setattr(actions, 'monotonic', lambda: time.monotonic() + actions.LIFETIME + 1)
    with pytest.raises(ValueError, match='expired'):
        actions.get_preview(token)
    with pytest.raises(ValueError):
        actions.save_preview(token)
    assert not (media / 'Film.sl.srt').exists()


@pytest.mark.parametrize('change', ['rescan', 'replace_video', 'move_mount'])
def test_stale_preview_cannot_write_into_a_changed_library(media, scan_id, change, monkeypatch):
    token = actions.preview(scan_id, 0, 'sl', SRT.encode())['token']
    if change == 'rescan':
        assert actions.collection.start('Movies', True, False)
        assert _complete(actions.collection) != scan_id
    elif change == 'replace_video':
        (media / 'Film.mkv').write_bytes(b'different video')
    else:
        new_mount = media.parent.parent / 'other'
        (new_mount / 'Movies').mkdir(parents=True)
        monkeypatch.setenv('SUBLEXARR_MEDIA_ROOT', str(new_mount))
    with pytest.raises(ValueError):
        actions.save_preview(token)
    assert not list(media.parent.parent.rglob('*.srt'))


def test_convert_returns_only_an_export_token_and_preserves_flags_and_source(media, scan_id):
    token = actions.process(scan_id, 0, 'convert', 0, 'en', 'en', None, 123)
    assert isinstance(token, str)
    result = actions.get_preview(token)
    assert result.filename == 'Film.en.sdh.srt'
    assert b'00:00:00,000 --> 00:00:01,000\nHello!' in result.payload
    assert (media / 'Film.en.sdh.vtt').read_bytes() == VTT
    assert not list(media.glob('*.srt'))


def test_replaced_sidecar_is_rejected_before_processing(media, scan_id, monkeypatch):
    (media / 'Film.en.sdh.vtt').write_bytes(VTT.replace(b'Hello!', b'Different dialogue'))
    read = Mock()
    monkeypatch.setattr(actions, '_read', read)
    with pytest.raises(JobFailed):
        actions.process(scan_id, 0, 'convert', 0, 'en', 'en', None, 123)
    read.assert_not_called()
    assert not actions._cache


@pytest.mark.parametrize('codec', ['pgssub', 'subrip'])
def test_conversion_reads_selected_embedded_stream_from_verified_handle(media, monkeypatch, codec):
    from utilities import bitmap_ocr, collection

    forced = Track('sl', codec, 7, forced=True, partial=True)
    commentary = Track('en', 'subrip', 8, partial=True, commentary=True)
    monkeypatch.setattr(collection, 'probe', lambda source: [forced, commentary])
    assert actions.collection.start('Movies', True, True)
    scan_id = _complete(actions.collection)
    text = Mock(return_value=actions.parse(SRT.encode()))
    ocr = Mock(return_value=actions.parse(SRT.encode()))
    monkeypatch.setattr(actions, 'extract_text', text)
    monkeypatch.setattr(bitmap_ocr, 'recognize', ocr)
    with pytest.raises(JobFailed):
        actions.process(scan_id, 0, 'convert', 2, 'en', 'en', None, 123)
    token = actions.process(scan_id, 0, 'convert', 1, 'sl', 'sl', None, 123)
    if codec == 'pgssub':
        text.assert_not_called()
        assert ocr.call_args.args[1:3] == (7, 'slv')
        handle = ocr.call_args.args[0]
    else:
        ocr.assert_not_called()
        assert text.call_args.args[1] == forced
        handle = text.call_args.args[0]
    assert Path(handle.name) == media / 'Film.mkv' and handle.closed
    result = actions.get_preview(token)
    assert result.filename == 'Film.sl.forced.srt' and result.payload == SRT.encode()
    assert not list(media.glob('*.srt'))


def test_translation_uses_a_private_source_and_destination(media, scan_id, monkeypatch):
    from subtitles.tools.translate.services.translator_factory import TranslatorFactory

    def translate(job_id):
        src, dest = [Path(factory.call_args.kwargs[key]) for key in ('source_srt_file', 'dest_srt_file')]
        assert job_id == 123 and b'Hello!' in src.read_bytes()
        assert src.parent == dest.parent and not src.is_relative_to(media)
        dest.write_text(SRT, encoding='utf-8')
        return True

    factory = Mock(return_value=SimpleNamespace(translate=translate))
    monkeypatch.setattr(TranslatorFactory, 'create_translator', factory)
    monkeypatch.setattr(settings.translator, 'translator_type', 'gemini')
    token = actions.process(scan_id, 0, 'translate', 0, 'en', 'sl', 'gemini', 123)
    export = actions.get_preview(token)
    assert export.filename == 'Film.sl.sdh.srt' and export.payload == SRT.encode()
    assert factory.call_args.args == ('gemini',)
    kwargs = factory.call_args.kwargs
    assert (kwargs['media_type'], kwargs['from_lang'], kwargs['to_lang']) == ('folder', 'en', 'slv')
    assert not Path(kwargs['source_srt_file']).parent.exists()
    assert (media / 'Film.en.sdh.vtt').read_bytes() == VTT and not list(media.glob('*.srt'))


@pytest.mark.parametrize('success', [True, False])
def test_sync_previews_only_reliable_alignment_and_cleans_up(media, scan_id, monkeypatch, success):
    from subtitles.tools.subsyncer import SubSyncer

    def sync(video, src, language, hi, forced, *args, **kwargs):
        assert Path(video) == media / 'Film.mkv' and not Path(src).is_relative_to(media)
        assert language == 'en' and hi and not forced and kwargs['job_id'] == 123
        source = Path(src)
        source.write_bytes(source.read_bytes().replace(b'00:00:01,000', b'00:00:02,000'))
        return {'sync_was_successful': success}

    service = Mock(side_effect=sync)
    monkeypatch.setattr(SubSyncer, 'sync', service)
    monkeypatch.setattr(settings.subsync, 'debug', False)
    if success:
        token = actions.process(scan_id, 0, 'sync', 0, 'en', 'en', None, 123)
        export = actions.get_preview(token)
        assert export.filename == 'Film.en.sdh.synced.srt' and b'00:00:02,000' in export.payload
    else:
        with pytest.raises(JobFailed):
            actions.process(scan_id, 0, 'sync', 0, 'en', 'en', None, 123)
        assert not actions._cache
    assert not Path(service.call_args.args[1]).parent.exists()
    assert (media / 'Film.en.sdh.vtt').read_bytes() == VTT and not list(media.glob('*.srt'))


def test_job_cancellation_and_provider_errors_leave_no_preview(media, scan_id, monkeypatch):
    translate = Mock(side_effect=RuntimeError('sensitive provider details'))
    monkeypatch.setattr(actions, '_translate', translate)
    with pytest.raises(JobFailed) as exc:
        actions.process(scan_id, 0, 'translate', 0, 'en', 'sl', 'gemini', 123)
    assert 'sensitive' not in str(exc.value)
    assert not translate.call_args.args[1].parent.exists()
    monkeypatch.setattr(jobs_queue, 'raise_if_cancel_requested', Mock(side_effect=JobCanceled))
    with pytest.raises(JobCanceled):
        actions.process(scan_id, 0, 'translate', 0, 'en', 'sl', 'gemini', 123)
    assert translate.call_count == 1 and not actions._cache and not list(media.glob('*.srt'))


@pytest.mark.parametrize('update', [{'hours': 1}, {'hours': False}, {'name': '  '}, {'folder': '../'},
                                    {'profileId': True}, {'id': 'missing'}, {'embedded': 'false'}])
def test_invalid_library_is_never_persisted(media, update):
    with pytest.raises(ValueError):
        actions.libraries.save({**LIBRARY, **update})
    assert not actions.libraries.path.exists()


def test_failed_atomic_save_preserves_previous_configuration_and_scan(media, monkeypatch):
    saved = actions.libraries
    key = saved.save(LIBRARY)
    with pytest.raises(ValueError):
        saved.save(dict(LIBRARY, name=' movies '))
    assert saved.start(key)
    scan = _complete(saved.scanner(key))
    with monkeypatch.context() as patch:
        patch.setattr(folder_libraries.os, 'replace', Mock(side_effect=OSError('disk error')))
        with pytest.raises(OSError):
            saved.save(dict(LIBRARY, id=key, name='Rename'))
    assert Libraries(saved.path).list() == [dict(LIBRARY, id=key, profileId=None)]
    assert list(saved.path.parent.iterdir()) == [saved.path]
    assert saved.by_scan(scan) is saved.scanner(key)


@pytest.mark.parametrize('change', ['edit', 'remove'])
def test_saved_library_change_retires_old_scans_and_previews(media, change):
    saved = actions.libraries
    key = saved.save(LIBRARY)
    assert saved.start(key)
    job = saved.scanner(key)
    scan = _complete(job)
    token = actions.preview(scan, 0, 'sl', SRT.encode())['token']
    if change == 'edit':
        assert saved.save(dict(LIBRARY, id=key, recursive=False)) == key
        assert saved.scanner(key) is not job
    else:
        saved.remove(key)
        assert not saved.list()
    assert saved.by_scan(scan) is None
    with pytest.raises(ValueError):
        job.file(scan, 0)
    with pytest.raises(ValueError):
        actions.save_preview(token)
    assert not list(media.glob('*.srt'))


def test_schedule_skips_manual_libraries_and_starts_one_due_scan_per_pass(media, monkeypatch):
    saved = actions.libraries
    manual = saved.save(dict(LIBRARY, name='Manual', hours=0))
    first = saved.save(LIBRARY)
    second = saved.save(dict(LIBRARY, name='Second', hours=12))
    now = 1234
    monkeypatch.setattr(folder_libraries, 'time', SimpleNamespace(monotonic=lambda: now))
    saved.scheduled()
    initial = _complete(saved.scanner(first))
    assert saved.scanner(second).current_id is None
    saved.scheduled()
    other = _complete(saved.scanner(second))
    now += 6 * 3600 - 1
    saved.scheduled()
    assert saved.scanner(first).current_id == initial
    now += 1
    saved.scheduled()
    assert _complete(saved.scanner(first)) != initial
    assert saved.scanner(second).current_id == other and saved.scanner(manual).current_id is None
    assert (media / 'Film.en.sdh.vtt').read_bytes() == VTT and not list(media.glob('*.srt'))


def test_unavailable_mount_retries_without_waiting_for_another_interval(media, monkeypatch):
    saved = actions.libraries
    key = saved.save(LIBRARY)
    with monkeypatch.context() as patch:
        patch.setenv('SUBLEXARR_MEDIA_ROOT', str(media.parent / 'offline'))
        saved.scheduled()
        assert saved.scanner(key).current_id is None
    saved.scheduled()
    assert _complete(saved.scanner(key))


def test_scheduled_refresh_does_not_invalidate_a_job_or_preview(media, monkeypatch):
    saved = actions.libraries
    key = saved.save(LIBRARY)
    assert saved.start(key)
    job = saved.scanner(key)
    scan = _complete(job)
    saved.last[key] -= 7 * 3600
    active = [{'module': 'utilities.folder_actions', 'kwargs': {'scan_id': scan}}]
    monkeypatch.setattr(jobs_queue, 'list_jobs_from_queue', lambda status: active)
    saved.scheduled()
    assert job.current_id == scan
    active.clear()
    actions.preview(scan, 0, 'sl', SRT.encode())
    saved.scheduled()
    assert job.current_id == scan
    monkeypatch.setattr(actions, 'monotonic', lambda: float('inf'))
    saved.scheduled()
    assert _complete(job) != scan


def test_saved_file_has_only_the_read_access_of_its_video(media):
    import os
    if os.name == 'nt':
        pytest.skip('POSIX mode bits only')
    (media / 'Film.mkv').chmod(0o640)
    assert actions.collection.start('Movies', True, False)
    scan = _complete(actions.collection)
    token = actions.preview(scan, 0, 'sl', SRT.encode())['token']
    name = actions.save_preview(token)
    assert (media / name).stat().st_mode & 0o777 == 0o640
