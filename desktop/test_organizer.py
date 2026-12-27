"""Synthetic folders only. No library, network, or provider credentials needed."""

from pathlib import Path
import tempfile
from threading import Event
import unittest

from desktop.organizer import scan


SRT = "1\n00:00:00,250 --> 00:00:02,450\nŽivjo, svet!\n\n"
VTT = "WEBVTT\n\n00:00:00.250 --> 00:00:02.450\nŽivjo, svet!\n\n"


class FolderTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.movie = self.make("First Film.mkv", "video data")

    def make(self, name, content=SRT):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        return path

    def test_preview_is_read_only_and_export_preserves_original(self):
        src = self.make("Subs/First.Film.eng.forced.vtt", VTT)
        before = src.read_bytes()
        plan = scan(self.root)
        entry, = plan.entries
        self.assertEqual(entry.state, "Ready")
        self.assertEqual(entry.output, self.root / "First Film.en.forced.srt")
        self.assertFalse(entry.output.exists())
        result = plan.write(entry)
        self.assertIn("00:00:00,250 --> 00:00:02,450", result.read_text(encoding="utf-8"))
        self.assertIn("Živjo", result.read_text(encoding="utf-8"))
        self.assertEqual(src.read_bytes(), before)
        self.assertEqual(self.movie.read_text(), "video data")
        self.assertEqual({e.state for e in scan(self.root).entries}, {"Existing"})

    def test_same_language_duplicates_block_each_other(self):
        self.make("First Film.slv.srt")
        self.make("First Film.Slovenian.vtt", VTT)
        plan = scan(self.root)
        self.assertEqual([e.state for e in plan.entries], ["Conflict", "Conflict"])
        plan.entries[0].video = None
        plan.refresh()
        self.assertEqual(plan.entries[1].state, "Ready")

    def test_late_arrival_is_not_overwritten(self):
        self.make("First.Film.eng.srt")
        plan = scan(self.root)
        target = self.make("First Film.en.srt", "Keep this!")
        with self.assertRaises(FileExistsError):
            plan.write(plan.entries[0])
        self.assertEqual(target.read_text(), "Keep this!")
        self.assertFalse(list(self.root.glob("*.tmp")))

    def test_no_guessing_from_a_single_video_or_missing_language(self):
        self.make("First Film.srt")
        self.make("English.srt")
        plan = scan(self.root)
        self.assertEqual([e.state for e in plan.entries], ["Review", "Review"])
        for entry in plan.entries:
            self.assertIsNone(entry.output)
        chosen = next(e for e in plan.entries if e.language == "en")
        chosen.video = self.movie
        plan.refresh()
        self.assertEqual(chosen.state, "Ready")
        self.assertEqual(plan.write(chosen).read_text(encoding="utf-8"), SRT)

    def test_two_video_formats_require_manual_matching(self):
        self.make("First Film.mp4")
        self.make("First Film.English.srt")
        self.assertEqual(scan(self.root).entries[0].state, "Review")

    def test_hindi_and_hearing_impaired_are_distinct(self):
        self.make("First Film.hi.srt")
        self.make("First Film.eng.hi.srt")
        names = {e.output.name for e in scan(self.root).entries}
        self.assertEqual(names, {"First Film.hi.srt", "First Film.en.sdh.srt"})

    def test_rejects_modified_video_or_source(self):
        src = self.make("First Film.eng.srt")
        for path in (src, self.movie):
            plan = scan(self.root)
            path.write_bytes(path.read_bytes() + b"changed")
            with self.assertRaises(ValueError):
                plan.write(plan.entries[0])

    def test_bad_text_is_not_published(self):
        self.make("First Film.eng.srt", "empty")
        plan = scan(self.root)
        with self.assertRaises(ValueError):
            plan.write(plan.entries[0])
        self.assertFalse(plan.entries[0].output.exists())

    def test_ignores_nested_folders_when_requested(self):
        self.make("Folder/Sub.en.srt")
        self.assertFalse(scan(self.root, recursive=False).entries)
        self.assertEqual(scan(self.root).entries[0].state, "Unmatched")

    def test_cancel(self):
        event = Event()
        event.set()
        with self.assertRaises(InterruptedError):
            scan(self.root, cancel=event)


if __name__ == "__main__":
    unittest.main()
