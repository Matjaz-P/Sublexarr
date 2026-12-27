"""The local sampler never contacts a provider during automated tests."""

import json
from unittest.mock import Mock

import pytest

import try_subtitles as sampler


@pytest.fixture
def sample(tmp_path, monkeypatch):
    folder = tmp_path / "samples"
    inputs = folder / "english"
    inputs.mkdir(parents=True)
    file = inputs / "Example.en.srt"
    file.write_text("1\n00:00:00,990 --> 00:00:02,005\nHello <script>!\n\n"
                    "2\n00:00:02,301 --> 00:00:03,012\nWhere are we?\n\n", encoding="utf-8")
    monkeypatch.setattr(sampler, "SAMPLES", folder)
    monkeypatch.setattr(sampler, "KEY_FILE", tmp_path / ".env.gemini")
    monkeypatch.setattr(sampler.sys, "argv", ["try_subtitles.py"])
    post = Mock()
    monkeypatch.setattr(sampler.requests, "post", post)
    return folder, post


def test_preparation_does_not_send_text_or_keys(sample, monkeypatch):
    folder, post = sample
    monkeypatch.setattr(sampler.sys, "argv", ["try_subtitles.py", "--prepare"])
    sampler.main()
    sampler.preview()
    assert (folder / "clips" / "Example.en.srt").exists()
    assert "&lt;script&gt;" in (folder / "Review.html").read_text(encoding="utf-8")
    post.assert_not_called()


def test_sampler_does_not_call_google_without_a_key(sample):
    _, post = sample
    with pytest.raises(SystemExit, match="Google AI Studio"):
        sampler.main()
    post.assert_not_called()


def test_sampler_preserves_timing_and_skips_existing_output(sample):
    folder, post = sample
    sampler.KEY_FILE.write_text("GEMINI_API_KEY=fake-test-key\n", encoding="utf-8")
    payload = [{"index": "1", "content": "Kje smo?"}, {"index": "0", "content": "Živjo!"}]
    post.return_value.json.return_value = {"candidates": [
        {"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(payload)}]}}]}
    sampler.main()
    sampler.main()
    sampler.preview()
    assert post.call_count == 1
    assert "fake-test-key" not in str(post.call_args.kwargs["json"])
    html = (folder / "Review.html").read_text(encoding="utf-8")
    assert "fake-test-key" not in html and "Živjo!" in html
    target = folder / "clips" / "Example.sl.srt"
    cues = list(sampler.srt.parse(target.read_text(encoding="utf-8")))
    assert [cue.content for cue in cues] == ["Živjo!", "Kje smo?"]
    assert cues[1].start.total_seconds() == 2.301


def test_sampler_stops_after_quota_response(sample):
    folder, post = sample
    sampler.KEY_FILE.write_text("GEMINI_API_KEY=fake-test-key\n", encoding="utf-8")
    response = sampler.requests.Response()
    response.status_code = 429
    post.return_value = response
    with pytest.raises(SystemExit, match="429"):
        sampler.main()
    assert post.call_count == 1
    assert not list((folder / "clips").glob("*.sl.srt"))
