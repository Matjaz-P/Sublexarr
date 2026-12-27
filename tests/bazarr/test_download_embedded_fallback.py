import logging
from types import SimpleNamespace

from subzero.language import Language

from subtitles.download import (
    _extract_and_translate_embedded_fallback,
    _find_embedded_fallback_source,
    generate_subtitles,
)


def test_find_embedded_fallback_source_selects_matching_indexed_embedded_track(mocker):
    video = SimpleNamespace(sonarrEpisodeId=99)
    get_subtitles = mocker.patch(
        "subtitles.download.get_subtitles",
        return_value=[
            {"id": 1, "code3": "eng", "embedded_track_id": None},
            {"id": 2, "code3": "fra", "embedded_track_id": 4},
            {"id": 3, "code3": "eng", "embedded_track_id": 7},
        ],
    )

    result = _find_embedded_fallback_source(video, "en", "series")

    assert result["id"] == 3
    get_subtitles.assert_called_once_with(sonarr_episode_id=99)


def test_find_embedded_fallback_source_uses_movie_id(mocker):
    video = SimpleNamespace(radarrId=42)
    get_subtitles = mocker.patch(
        "subtitles.download.get_subtitles",
        return_value=[{"id": 5, "code3": "eng", "embedded_track_id": 8}],
    )

    result = _find_embedded_fallback_source(video, "en", "movie")

    assert result["id"] == 5
    get_subtitles.assert_called_once_with(radarr_id=42)


def test_find_embedded_fallback_source_ignores_unindexed_or_other_language_tracks(mocker):
    video = SimpleNamespace(radarrId=42)
    mocker.patch(
        "subtitles.download.get_subtitles",
        return_value=[
            {"id": 1, "code3": "eng", "embedded_track_id": None},
            {"id": 2, "code3": "fra", "embedded_track_id": 7},
        ],
    )

    assert _find_embedded_fallback_source(video, "en", "movie") is None


def test_embedded_fallback_uses_shared_extractor_then_translates(mocker):
    extract = mocker.patch(
        "subtitles.embedded.extract_embedded_subtitle",
        return_value="/media/movie.en.extracted.srt",
    )
    translate = mocker.patch(
        "subtitles.download._translate_fallback_source",
        return_value="/media/movie.fr.srt",
    )

    result = _extract_and_translate_embedded_fallback(
        subtitles_id=7,
        video_path="/media/movie.mkv",
        from_lang="en",
        to_lang="fr",
        forced=False,
        hi=False,
        media_type="movie",
        sonarr_series_id=None,
        sonarr_episode_id=None,
        radarr_id=42,
        original_format=False,
        job_id=123,
    )

    assert result == "/media/movie.fr.srt"
    extract.assert_called_once_with(
        subtitles_id=7,
        media_type="movie",
        job_id=123,
        filename_suffix=".extracted",
        for_translation=True,
    )
    translate.assert_called_once_with(
        video_path="/media/movie.mkv",
        source_srt_file="/media/movie.en.extracted.srt",
        from_lang="en",
        to_lang="fr",
        forced=False,
        hi=False,
        media_type="movie",
        sonarr_series_id=None,
        sonarr_episode_id=None,
        radarr_id=42,
        original_format=False,
        job_id=123,
    )


def test_embedded_fallback_without_job_id_queues_combined_operation(mocker):
    enqueue = mocker.patch("subtitles.download.jobs_queue.add_job_from_function", return_value=1)
    extract = mocker.patch("subtitles.embedded.extract_embedded_subtitle")
    translate = mocker.patch("subtitles.download._translate_fallback_source")

    result = _extract_and_translate_embedded_fallback(
        subtitles_id=7,
        video_path="/media/movie.mkv",
        from_lang="en",
        to_lang="fr",
        forced=False,
        hi=False,
        media_type="movie",
        sonarr_series_id=None,
        sonarr_episode_id=None,
        radarr_id=42,
        original_format=False,
    )

    assert result is True
    enqueue.assert_called_once()
    extract.assert_not_called()
    translate.assert_not_called()


def _fallback_search(mocker):
    class Video:
        original_path = "/media/Movie.mkv"
        radarrId = 42
        sonarrEpisodeId = None
        sonarrSeriesId = None

    video = Video()
    pool = SimpleNamespace(providers=["test-provider"])
    settings = mocker.MagicMock()
    settings.general.utf8_encode = False
    settings.general.minimum_score = 90
    settings.general.minimum_score_movie = 70
    settings.general.subzero_mods = ""
    settings.general.chmod_enabled = False
    settings.translator.translate_fallback_enabled = True
    settings.translator.translate_fallback_source_language = "en"
    settings.embeddedsubtitles.prefer_embedded = False

    mocker.patch("subtitles.pool._update_pool", return_value=False)
    mocker.patch("subtitles.download.settings", settings)
    mocker.patch("subtitles.download.get_array_from", return_value=[])
    mocker.patch("subtitles.download.get_profiles_list", return_value={"originalFormat": False, "items": []})
    mocker.patch("subtitles.download._get_pool", return_value=pool)
    mocker.patch("subtitles.download._get_language_obj", return_value={Language("fra")})
    mocker.patch("subtitles.download._set_forced_providers")
    mocker.patch("subtitles.download._get_scores", return_value=(0, 100, {}))
    mocker.patch("subtitles.download.get_video", return_value=video)
    mocker.patch("subtitles.download.get_target_folder", return_value=None)
    mocker.patch("subtitles.download.get_subtitles", return_value=[])
    download = mocker.patch("subtitles.download.download_best_subtitles")
    find_source = mocker.patch("subtitles.download._find_embedded_fallback_source", return_value=None)
    extract = mocker.patch("subtitles.download._extract_and_translate_embedded_fallback")
    translate = mocker.patch("subtitles.download._translate_fallback_source")
    save = mocker.patch("subtitles.download.save_subtitles", return_value=[])
    process = mocker.patch("subtitles.download.process_subtitle")
    mocker.patch("subtitles.download.subliminal")

    return SimpleNamespace(
        video=video,
        settings=settings,
        download=download,
        find_source=find_source,
        extract=extract,
        translate=translate,
        save=save,
        process=process,
    )


def _run_fallback_search(job_id=99, target="fr", **options):
    return list(generate_subtitles(
        path="/media/Movie.mkv",
        languages=[(target, "False", "False")],
        audio_language="English",
        sceneName=None,
        title="Movie",
        media_type="movie",
        profile_id=1,
        job_id=job_id,
        **options,
    ))


def test_upgrade_never_spends_quota_on_an_existing_sidecar(mocker):
    ctx = _fallback_search(mocker)
    ctx.download.return_value = {ctx.video: []}
    external = mocker.patch("subtitles.download._find_external_fallback_source")
    _run_fallback_search(is_upgrade=True)
    ctx.download.assert_called_once()
    external.assert_not_called()
    ctx.find_source.assert_not_called()
    ctx.translate.assert_not_called()


def test_wrong_language_cannot_remove_upgraded_subtitle(mocker):
    ctx = _fallback_search(mocker)
    ctx.download.return_value = {ctx.video: [SimpleNamespace(format="srt", mods=None)]}
    ctx.save.return_value = [SimpleNamespace(language=Language("eng"), matches=set(), storage_path="Movie.en.srt")]
    remove = mocker.patch("subtitles.download._remove_superseded_subtitle")
    _run_fallback_search(is_upgrade=True, previous_subtitles_to_delete="Movie.fr.srt")
    remove.assert_not_called()
    ctx.translate.assert_not_called()


def test_generate_subtitles_uses_embedded_fallback_when_providers_miss(mocker):
    ctx = _fallback_search(mocker)
    ctx.download.side_effect = [{ctx.video: []}, {ctx.video: []}]
    ctx.find_source.return_value = {"id": 7, "code3": "eng", "embedded_track_id": 3}
    ctx.extract.return_value = "/media/Movie.fr.srt"

    _run_fallback_search()

    ctx.find_source.assert_called_once_with(ctx.video, "en", "movie", False)
    ctx.extract.assert_called_once_with(
        subtitles_id=7,
        video_path="/media/Movie.mkv",
        from_lang="en",
        to_lang="fr",
        forced=False,
        hi=False,
        media_type="movie",
        sonarr_series_id=None,
        sonarr_episode_id=None,
        radarr_id=42,
        original_format=False,
        job_id=99,
    )


def test_generate_subtitles_translates_downloaded_source_fallback(mocker):
    ctx = _fallback_search(mocker)
    ctx.download.side_effect = [
        {ctx.video: []},
        {ctx.video: [SimpleNamespace(format="srt", mods=None)]},
    ]
    ctx.save.return_value = [
        SimpleNamespace(language=Language("eng"), storage_path="/media/Movie.en.srt", matches=set()),
    ]
    ctx.translate.return_value = "/media/Movie.fr.srt"

    _run_fallback_search()

    ctx.find_source.assert_not_called()
    ctx.save.assert_called_once()
    ctx.translate.assert_called_once_with(
        video_path="/media/Movie.mkv",
        source_srt_file="/media/Movie.en.srt",
        from_lang="en",
        to_lang="fr",
        forced=False,
        hi=False,
        media_type="movie",
        sonarr_series_id=None,
        sonarr_episode_id=None,
        radarr_id=42,
        original_format=False,
        job_id=99,
    )
    ctx.process.assert_not_called()


def test_generate_subtitles_skips_fallback_when_disabled(mocker):
    ctx = _fallback_search(mocker)
    ctx.settings.translator.translate_fallback_enabled = False
    ctx.download.side_effect = [{ctx.video: []}]

    _run_fallback_search()

    assert ctx.download.call_count == 1
    ctx.find_source.assert_not_called()
    ctx.translate.assert_not_called()


def test_generate_subtitles_skips_fallback_when_no_source_is_available(mocker):
    ctx = _fallback_search(mocker)
    ctx.download.side_effect = [{ctx.video: []}, {ctx.video: []}]

    _run_fallback_search()

    ctx.find_source.assert_called_once_with(ctx.video, "en", "movie", False)
    ctx.extract.assert_not_called()
    ctx.save.assert_not_called()
    ctx.translate.assert_not_called()


def test_generate_subtitles_keeps_downloaded_source_when_translation_fails(mocker, caplog):
    ctx = _fallback_search(mocker)
    ctx.download.side_effect = [
        {ctx.video: []},
        {ctx.video: [SimpleNamespace(format="srt", mods=None)]},
    ]
    ctx.save.return_value = [
        SimpleNamespace(language=Language("eng"), storage_path="/media/Movie.en.srt", matches=set()),
    ]
    ctx.translate.side_effect = RuntimeError("translation failed")

    with caplog.at_level(logging.ERROR):
        assert _run_fallback_search() == []

    ctx.translate.assert_called_once()
    ctx.process.assert_not_called()
    assert "failed translating fallback subtitle" in caplog.text


def test_fallback_prefers_existing_english_srt_over_downloading_another_copy(mocker, tmp_path):
    ctx = _fallback_search(mocker)
    ctx.download.return_value = {ctx.video: []}
    path = tmp_path / "Movie.en.srt"
    path.touch()
    mocker.patch("subtitles.download.get_subtitles", return_value=[
        {"path": str(path), "code2": "en", "forced": False, "hi": False},
    ])
    _run_fallback_search()
    assert ctx.download.call_count == 1
    assert ctx.translate.call_args.kwargs["source_srt_file"] == str(path)
    ctx.save.assert_not_called()
    ctx.extract.assert_not_called()


def test_generate_subtitles_skips_fallback_when_target_is_source_language(mocker):
    ctx = _fallback_search(mocker)
    mocker.patch("subtitles.download._get_language_obj", return_value={Language("eng")})
    ctx.download.side_effect = [{ctx.video: []}]

    _run_fallback_search(target="en")

    assert ctx.download.call_count == 1
    ctx.find_source.assert_not_called()
    ctx.extract.assert_not_called()
    ctx.translate.assert_not_called()


def test_generate_subtitles_saves_same_language_provider_subtitle_without_translating(mocker):
    ctx = _fallback_search(mocker)
    mocker.patch("subtitles.download._get_language_obj", return_value={Language("eng")})
    subtitle = SimpleNamespace(language=Language("eng"), storage_path="/media/Movie.en.srt", matches=set())
    ctx.download.side_effect = [{ctx.video: [SimpleNamespace(format="srt", mods=None)]}]
    ctx.save.return_value = [subtitle]

    _run_fallback_search(target="en")

    ctx.translate.assert_not_called()
    ctx.process.assert_called_once()
    assert ctx.process.call_args.kwargs["subtitle"] is subtitle


def _translation_first(mocker):
    ctx = _fallback_search(mocker)
    mocker.patch('subtitles.download.get_profiles_list', return_value={'items': [], 'autoTranslateFirst': True})
    ctx.download.return_value = {ctx.video: []}
    ctx.find_source.return_value = {'id': 19, 'hi': False}
    return ctx


def test_translation_first_uses_local_embedded_track_before_providers(mocker):
    ctx = _translation_first(mocker)
    _run_fallback_search()
    ctx.extract.assert_called_once()
    assert ctx.extract.call_args.kwargs['subtitles_id'] == 19
    assert ctx.extract.call_args.kwargs['to_lang'] == 'fr'
    ctx.download.assert_not_called()


def test_translation_first_uses_local_file_before_embedded_or_providers(mocker):
    ctx = _translation_first(mocker)
    mocker.patch('subtitles.download._find_external_fallback_source', return_value={'path': '/movie.en.srt'})
    _run_fallback_search()
    ctx.translate.assert_called_once()
    assert ctx.translate.call_args.kwargs['source_srt_file'] == '/movie.en.srt'
    ctx.extract.assert_not_called()
    ctx.download.assert_not_called()


def test_translation_first_never_enables_automatic_translation_or_translates_upgrades(mocker):
    ctx = _translation_first(mocker)
    _run_fallback_search(is_upgrade=True)
    ctx.settings.translator.translate_fallback_enabled = False
    _run_fallback_search()
    ctx.extract.assert_not_called()
    ctx.translate.assert_not_called()
    assert ctx.download.call_count == 2


def test_translation_first_failure_still_searches_but_does_not_retry_translation(mocker):
    ctx = _translation_first(mocker)
    ctx.extract.return_value = None
    _run_fallback_search()
    ctx.extract.assert_called_once()
    ctx.translate.assert_not_called()
    ctx.download.assert_called_once()
