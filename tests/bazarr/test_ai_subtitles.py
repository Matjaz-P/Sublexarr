import json
from pathlib import Path
from types import SimpleNamespace

import pytest
import pysubs2
import requests
import srt

from subtitles.tools import bitmap
from subtitles.tools.convert import convert_to_srt
from subtitles.tools.translate.main import translate_subtitles_file
from subtitles.tools.translate.services import gemini_translator as gemini
from subtitles.tools.translate.services import openai_compatible_translator as chat
from subtitles.tools.translate.services.translator_factory import TranslatorFactory


@pytest.fixture
def english(tmp_path):
    source = tmp_path / "Film.en.srt"
    source.write_text("1\n00:00:01,040 --> 00:00:03,067\nGood morning!\n\n"
                      "2\n00:00:04,500 --> 00:00:06,555\nWhere are we?\n\n", encoding="utf-8")
    return source


def response(*cues, status=200):
    result = requests.Response()
    result.status_code = status
    data = [{"index": str(index), "content": text} for index, text in cues]
    result._content = json.dumps({"candidates": [{"finishReason": "STOP", "content": {
        "parts": [{"text": json.dumps(data)}]}}]}).encode()
    return result


@pytest.fixture
def translate(english, mocker):
    mocker.patch.object(gemini.args, "config_dir", str(english.parent))
    config = SimpleNamespace(translator=SimpleNamespace(gemini_keys=["fake-key"], gemini_batch_size=1,
                             translator_type="gemini", gemini_model="gemini-3.1-flash-lite", translator_info=False),
                             general=SimpleNamespace(use_m49_language_tag=False))
    mocker.patch.object(gemini, "settings", config)
    mocker.patch("subtitles.tools.translate.main.settings", config)
    mocker.patch.object(gemini, "add_translator_info")
    mocker.patch.object(gemini, "get_description", return_value="")
    mocker.patch.object(gemini, "history_log_movie")
    mocker.patch("subtitles.tools.translate.main.get_target_folder", return_value=None)
    gemini._GEMINI_KEY_COOLDOWNS.clear()

    def run():
        return translate_subtitles_file(
            video_path=str(english.with_name("Film.mkv")), source_srt_file=str(english),
            from_lang="en", to_lang="sl", forced=False, hi=False, media_type="movie",
            sonarr_series_id=None, sonarr_episode_id=None, radarr_id=1, metadata=None, job_id=55)
    yield run
    gemini._GEMINI_KEY_COOLDOWNS.clear()


def test_gemini_resumes_after_quota_without_truncating_existing_subtitles(translate, english, mocker):
    target = english.with_name("Film.sl.srt")
    target.write_text("Existing", encoding="utf-8")
    post = mocker.patch.object(gemini.requests, "post", side_effect=[
        response((0, "Dobro jutro!")), response(status=429), response((1, "Kje smo?"))])
    with pytest.raises(RuntimeError, match="rate limited"):
        translate()
    assert target.read_text(encoding="utf-8") == "Existing"
    assert post.call_count == 2
    gemini._GEMINI_KEY_COOLDOWNS.clear()
    assert Path(translate()) == target
    assert post.call_count == 3
    assert "fake-key" not in post.call_args.args[0]
    assert post.call_args.kwargs["headers"]["x-goog-api-key"] == "fake-key"
    assert post.call_args.kwargs["timeout"] > 0
    payload = post.call_args.kwargs["json"]
    assert json.loads(payload["contents"][0]["parts"][0]["text"]) == [{"index": "1", "content": "Where are we?"}]
    assert "Slovenian" in payload["systemInstruction"]["parts"][0]["text"]
    assert not list((english.parent / "cache" / "translations").glob("*.json"))
    original = list(srt.parse(english.read_text(encoding="utf-8")))
    result = list(srt.parse(target.read_text(encoding="utf-8")))
    assert [s.content for s in result] == ["Dobro jutro!", "Kje smo?"]
    assert [(s.start, s.end) for s in result] == [(s.start, s.end) for s in original]


def test_changed_source_does_not_reuse_checkpoint(translate, english, mocker):
    post = mocker.patch.object(gemini.requests, "post", side_effect=[
        response((0, "Dobro jutro!")), requests.Timeout(), response((0, "Čau!")), response((1, "Kje smo?"))])
    with pytest.raises(requests.Timeout):
        translate()
    english.write_text(english.read_text(encoding="utf-8").replace("Good morning!", "Bye!"), encoding="utf-8")
    output = Path(translate())
    assert post.call_count == 4
    assert "Čau!" in output.read_text(encoding="utf-8")


@pytest.mark.parametrize("bad", [
    [(0, "A"), (0, "B")], [(0, "A"), (1, " ")], [(0, "A")], [(0, "A"), (2, "B")],
])
def test_gemini_rejects_misaligned_cues(bad, mocker):
    mocker.patch.object(gemini.requests, "post", return_value=response(*bad))
    with pytest.raises(ValueError):
        gemini.request_gemini("gemini-model", "key", [{"index": "0"}, {"index": "1"}], "Slovenian")


def test_gemini_reorders_response_without_moving_timecodes(mocker):
    mocker.patch.object(gemini.requests, "post", return_value=response((1, "B"), (0, "A")))
    assert gemini.request_gemini("gemini-model", "key", [{"index": "0"}, {"index": "1"}], "Slovenian") == ["A", "B"]


def test_gemini_connection_check_uses_a_single_test_phrase(api_client, api_key, mocker):
    post = mocker.patch.object(gemini.requests, "post", return_value=response((0, "Dobro jutro!")))
    result = api_client.post("/api/system/translator/test", headers={"X-API-KEY": api_key}, data={
        "provider": "gemini", "api_key": "test-key", "model": "gemini-model", "base_url": "https://example.com"})
    assert result.json["data"]["success"] is True
    assert "Dobro jutro!" in result.json["data"]["message"]
    post.assert_called_once()
    assert post.call_args.args[0] == "https://generativelanguage.googleapis.com/v1beta/models/gemini-model:generateContent"
    assert "test-key" not in result.json["data"]["message"]


@pytest.mark.parametrize("provider,host,prefix", [
    ("claude", "api.anthropic.com", "claude"), ("openai", "api.openai.com", "openai_cloud"),
])
def test_hosted_provider_uses_only_its_own_endpoint_and_key(provider, host, prefix, mocker, english):
    config = SimpleNamespace(openai_base_url="http://localhost:9000", openai_api_key="custom-key")
    setattr(config, prefix + "_model", "chosen-model")
    setattr(config, prefix + "_api_key", "hosted-key")
    mocker.patch.object(chat, "settings", SimpleNamespace(translator=config))
    mocker.patch.object(chat, "_validate_endpoint_url")
    mocker.patch.object(chat, "history_log_movie")
    mocker.patch.object(chat, "add_translator_info")
    post = mocker.patch.object(chat.requests, "post")
    post.return_value.json.return_value = {"choices": [{"finish_reason": "stop", "message": {
        "content": '[{"id": 2, "text": "Kje smo?"}, {"id": 1, "text": "Dobro jutro!"}]'}}]}
    target = english.with_name("Film.sl.srt")
    service = TranslatorFactory.create_translator(
        provider, source_srt_file=str(english), dest_srt_file=str(target), to_lang="slv",
        media_type="movie", sonarr_series_id=None, sonarr_episode_id=None, radarr_id=42,
        forced=False, hi=False, video_path="Film.mkv", from_lang="en", orig_to_lang="sl")
    service.translate(job_id=55)
    assert post.call_args.args == (f"https://{host}/v1/chat/completions",)
    assert post.call_args.kwargs["headers"]["Authorization"] == "Bearer hosted-key"
    assert "chat_template_kwargs" not in post.call_args.kwargs["json"]
    assert post.call_args.kwargs["json"]["model"] == "chosen-model"
    assert [cue.plaintext for cue in pysubs2.load(str(target))] == ["Dobro jutro!", "Kje smo?"]


@pytest.mark.parametrize("extension", [".ass", ".ssa", ".vtt"])
def test_convert_to_srt_preserves_timing_and_source(tmp_path, extension):
    source = tmp_path / ("Film.sl.forced" + extension)
    subs = pysubs2.SSAFile()
    subs.append(pysubs2.SSAEvent(start=1230, end=4560, text="Živjo!\\NČas je."))
    subs.save(str(source))
    original = source.read_bytes()
    target = Path(convert_to_srt(str(source)))
    assert source.read_bytes() == original
    assert target.name == "Film.sl.forced.srt"
    cue, = srt.parse(target.read_text(encoding="utf-8"))
    assert (cue.start.total_seconds(), cue.end.total_seconds()) == (1.23, 4.56)
    assert cue.content == "Živjo!\nČas je."
    with pytest.raises(FileExistsError):
        convert_to_srt(source)


def test_bitmap_cues_end_at_clear_or_explicit_duration(mocker):
    class Display(list):
        start_display_time = 0
        end_display_time = 0xFFFFFFFF

    rect = SimpleNamespace(x=0, y=0, width=2, height=2, planes=[bytes([0, 0, 0, 1])])
    first, clear, second = Display([rect]), Display(), Display([rect])
    first.pts, clear.pts, second.pts = 1050000, 2500000, 4100000
    second.end_display_time = 1500
    stream = mocker.Mock()
    stream.decode2.side_effect = [first, clear, second]
    ocr = mocker.Mock()
    ocr.GetUTF8Text.side_effect = ["Hello", "Goodbye"]
    events = bitmap._read_events([SimpleNamespace(size=10, duration=0)] * 3, stream, ocr, None)
    assert [(e.start, e.end, e.text) for e in events] == [(1050, 2500, "Hello"), (4100, 5600, "Goodbye")]


def test_ocr_reuses_only_unchanged_files_and_protects_manual_edits(mocker, tmp_path):
    mocker.patch.object(bitmap.args, "config_dir", str(tmp_path))
    video = tmp_path / "Film.mkv"
    video.write_bytes(b"synthetic media")
    target = tmp_path / "Film.en.srt"

    def recognize(source, track_id, language, destination, job_id):
        Path(destination).write_text("recognized", encoding="utf-8")

    read_track = mocker.patch.object(bitmap, "recognize_subtitles", side_effect=recognize)
    args = (video, 2, "eng", target, 11)
    assert bitmap.extract_bitmap(*args) == (str(target), False)
    assert bitmap.extract_bitmap(*args, for_translation=True) == (str(target), True)
    read_track.assert_called_once()
    target.write_text("manual edit", encoding="utf-8")
    other, reused = bitmap.extract_bitmap(*args, for_translation=True)
    assert not reused and Path(other) != target
    assert target.read_text(encoding="utf-8") == "manual edit"
    assert read_track.call_count == 2
    assert bitmap.extract_bitmap(*args, for_translation=True) == (other, True)
    video.write_bytes(b"replacement video with new content")
    with pytest.raises(FileExistsError):
        bitmap.extract_bitmap(*args, for_translation=True)


def test_ocr_wait_is_cancellable(mocker, tmp_path):
    from app.jobs_queue import JobCanceled
    lock = mocker.patch.object(bitmap, "_OCR_LOCK")
    lock.acquire.return_value = False
    mocker.patch.object(bitmap.jobs_queue, "raise_if_cancel_requested", side_effect=JobCanceled)
    with pytest.raises(JobCanceled):
        bitmap.extract_bitmap(tmp_path / "film.mkv", 1, "eng", tmp_path / "film.en.srt", 100)
    lock.release.assert_not_called()
    lock.acquire.assert_called_once_with(timeout=0.5)


def test_folder_gemini_resumes_in_a_different_staging_directory(translate, english, mocker, tmp_path):
    from app import config
    from utilities.folder_actions import _translate
    from desktop.library import Track

    mocker.patch.object(config, "settings", gemini.settings)
    post = mocker.patch.object(gemini.requests, "post", side_effect=[
        response((0, "Dobro jutro!")), response(status=429), response((1, "Kje smo?"))])
    video = tmp_path / "Film.mkv"
    track = Track("en", "srt")
    with pytest.raises(RuntimeError, match="rate limited"):
        _translate(video, english, tmp_path / "first.srt", "en", "sl", track, "gemini", 55)

    gemini._GEMINI_KEY_COOLDOWNS.clear()
    directory = tmp_path / "retry"
    directory.mkdir()
    second = directory / "source.srt"
    second.write_bytes(english.read_bytes())
    dest = directory / "translated.srt"
    _translate(video, second, dest, "en", "sl", track, "gemini", 56)
    assert post.call_count == 3
    assert [s.content for s in srt.parse(dest.read_text(encoding="utf-8"))] == ["Dobro jutro!", "Kje smo?"]
    gemini.history_log_movie.assert_not_called()
    assert not (tmp_path / "Film.sl.srt").exists()
