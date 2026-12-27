from pathlib import Path
import tempfile
from threading import Event
import unittest
from unittest.mock import patch

import pysubs2
import requests

from desktop.library import Track, discover
from desktop.translation import Budget, Pause, process

TEXT = "1\n00:00:01,040 --> 00:00:03,067\nGood morning!\n\n2\n00:00:05,125 --> 00:00:06,555\nWhere are we?\n\n"


class TranslationTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        self.video = self.file("Film.mkv", "synthetic video")
        self.cache = self.root / "cache"
        self.cancel = Event()
        self.budget = Budget(10)
        self.sent = []
        mock = patch("desktop.translation.request_gemini", side_effect=self.respond)
        self.request = mock.start()
        self.addCleanup(mock.stop)

    def file(self, name, content=TEXT):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        return path

    def respond(self, model, key, batch, target, description, timeout):
        self.assertEqual(target, "Slovenian")
        self.sent.append([c["index"] for c in batch])
        return [["Dobro jutro!", "Kje smo?"][int(c["index"])] for c in batch]

    def detect(self, tracks=()):
        with patch("desktop.library.probe", return_value=list(tracks)):
            work, warnings = discover(self.root, self.cache, self.cancel)
        self.assertFalse(warnings)
        self.assertEqual(len(work), 1)
        return work[0]

    def translate(self, item, *, local=False, key="test-only", model="example"):
        return process(item, key=key, model=model, budget=self.budget, directory=self.cache,
                       cancel=self.cancel, report=lambda _: None, local=local)

    def test_existing_slovenian_sidecar_prevents_probe_and_translation(self):
        sl = self.file("Film.slv.sdh.srt")
        self.file("Film.en.srt")
        with patch("desktop.library.probe", side_effect=AssertionError):
            work, _ = discover(self.root, self.cache, self.cancel)
        self.assertEqual(work[0].state, "Slovenian")
        with self.assertRaises(ValueError):
            self.translate(work[0])
        self.assertEqual(sl.read_text(encoding="utf-8"), TEXT)
        self.request.assert_not_called()

    def test_existing_embedded_slovenian_prevents_gemini(self):
        self.file("Film.eng.srt")
        row = self.detect([Track("sl", "pgssub", 3)])
        self.assertEqual(row.state, "Slovenian")
        self.assertTrue(row.local_export)
        with self.assertRaises(ValueError):
            self.translate(row)
        self.request.assert_not_called()

    def test_forced_english_is_not_a_full_source(self):
        self.file("Film.en.forced.srt")
        self.file("Film.und.srt")
        self.assertEqual(self.detect([Track("en", "srt", 3, partial=True)]).state, "No English")

    def test_forced_slovenian_does_not_hide_a_missing_full_translation(self):
        self.file("Film.sl.forced.srt")
        self.file("Subs/English.srt")
        self.assertEqual(self.detect().state, "Translate")

    def test_external_english_is_preferred_and_timing_survives(self):
        source = self.file("Film.English.srt")
        self.file("Film.en.sup", "unused")
        row = self.detect([Track("en", "srt", 1)])
        self.assertEqual(row.track.sidecar, source)
        output = self.translate(row)
        self.assertEqual(output.name, "Film.sl.srt")
        saved = pysubs2.load(str(output), encoding="utf-8")
        self.assertEqual([(e.start, e.end, e.plaintext) for e in saved],
                         [(1040, 3067, "Dobro jutro!"), (5125, 6555, "Kje smo?")])
        self.assertEqual(source.read_text(encoding="utf-8"), TEXT)
        self.assertFalse(list(self.cache.rglob("*.json")))
        self.assertEqual(self.budget.used, 1)

    def test_missing_source_and_duplicate_videos(self):
        self.assertEqual(self.detect().state, "No English")
        self.file("Film.mp4", "other")
        self.file("Film.en.srt")
        rows, _ = discover(self.root, self.cache, self.cancel)
        self.assertEqual([row.state for row in rows], ["Review", "Review"])

    def test_regional_suffix_is_recognized(self):
        self.file("Film.en-US.srt")
        self.assertEqual(self.detect().state, "Translate")
        self.file("Film.sl-SI.srt")
        self.assertEqual(self.detect().state, "Slovenian")

    def test_new_slovenian_track_prevents_sdh_translation(self):
        self.file("Film.en.hi.srt")
        row = self.detect()
        self.file("Film.sl.srt")
        with self.assertRaises(FileExistsError):
            self.translate(row)
        self.request.assert_not_called()

    def test_text_embedded_wins_over_image_sidecar(self):
        self.file("Film.eng.sup", "unused")
        row = self.detect([Track("en", "ssa", 2)])
        self.assertEqual(row.track.index, 2)
        self.assertEqual(row.state, "Translate")

    def test_local_ocr_never_needs_or_sends_a_key(self):
        row = self.detect([Track("en", "pgssub", 1)])
        self.assertEqual(row.state, "OCR + translate")
        with patch("bazarr.utilities.bitmap_ocr.recognize", return_value=pysubs2.SSAFile.from_string(TEXT)):
            output = self.translate(row, local=True, key="")
        self.assertEqual(output.name, "Film.en.srt")
        self.assertEqual(self.budget.used, 0)
        self.request.assert_not_called()

    def test_ocr_resume_reuses_recognized_dialogue(self):
        row = self.detect([Track("en", "dvdsub", 2, sdh=True)])
        with patch("desktop.translation.BATCH_SIZE", 1), patch(
                "bazarr.utilities.bitmap_ocr.recognize", return_value=pysubs2.SSAFile.from_string(TEXT)) as ocr:
            self.budget = Budget(1)
            with self.assertRaisesRegex(Pause, "limit"):
                self.translate(row)
            self.assertFalse(row.destination().exists())
            saved, = self.cache.rglob("*.json")
            self.assertNotIn("test-only", saved.read_text(encoding="utf-8"))
            self.budget = Budget(1)
            self.assertEqual(self.translate(row).name, "Film.sl.sdh.srt")
            ocr.assert_called_once()
            self.assertEqual(self.sent, [["0"], ["1"]])

    def test_quota_stops_the_run_without_publishing(self):
        self.file("Film.en.srt")
        row = self.detect()
        response = requests.Response()
        response.status_code = 429
        self.request.side_effect = requests.HTTPError(response=response)
        with self.assertRaisesRegex(Pause, "429"):
            self.translate(row)
        self.request.assert_called_once()
        self.assertFalse(row.destination().exists())

    def test_cancellation_after_response_can_resume_without_repeating_request(self):
        self.file("Film.en.srt")
        row = self.detect()
        def stop(*args, **kwargs):
            self.cancel.set()
            return self.respond(*args, **kwargs)
        self.request.side_effect = stop
        with self.assertRaises(Pause):
            self.translate(row)
        self.assertFalse(row.destination().exists())
        self.cancel.clear()
        self.assertTrue(self.translate(row).exists())
        self.request.assert_called_once()

    def test_external_files_that_change_are_rejected(self):
        original = self.file("Film.en.srt")
        row = self.detect()
        original.write_text("changed", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "changed"):
            self.translate(row)
        self.request.assert_not_called()

    def test_no_overwrite_when_target_appears_in_flight(self):
        self.file("Film.en.srt")
        row = self.detect()
        def simultaneous(*args, **kwargs):
            self.file("Film.sl.srt", "Keep this")
            return self.respond(*args, **kwargs)
        self.request.side_effect = simultaneous
        with self.assertRaises(FileExistsError):
            self.translate(row)
        self.assertEqual(row.destination().read_text(), "Keep this")

    def test_unchanged_files_reuse_metadata_but_new_sources_are_seen(self):
        self.file("torrent/Skip.mkv", "unwanted")
        with patch("desktop.library.probe", return_value=[]) as probe:
            before, _ = discover(self.root, self.cache, self.cancel)
            self.file("Film.en.srt")
            after, _ = discover(self.root, self.cache, self.cancel)
            probe.assert_called_once()
        self.assertEqual(before[0].state, "No English")
        self.assertEqual(after[0].state, "Translate")

    def test_no_send_without_key_and_valid_model(self):
        self.file("Film.en.srt")
        row = self.detect()
        with self.assertRaises(Pause):
            self.translate(row, key="")
        with self.assertRaises(Pause):
            self.translate(row, model="https://example.test")
        self.request.assert_not_called()


if __name__ == "__main__":
    unittest.main()
