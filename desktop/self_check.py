"""Synthetic fixtures shared by the Windows packaging check and unit tests."""

from pathlib import Path
import struct
from threading import Event
from time import monotonic, sleep


def synthetic_pgs():
    """A two-colour PGS caption, followed by its clear event."""
    from PIL import Image, ImageDraw, ImageFont

    def pack(fmt, *values):
        return struct.pack(">" + fmt, *values)

    def segment(seconds, code, payload):
        return b"PG" + pack("IIBH", seconds * 90000, 0, code, len(payload)) + payload

    font = ImageFont.truetype("arial.ttf", 52)
    width, height = 406, 76
    image = Image.new("L", (width, height))
    ImageDraw.Draw(image).text((12, 5), "Good morning!", font=font, fill=255)
    raw = bytearray()
    for y in range(height):
        for x in range(width):
            raw.extend(b"\x01" if image.getpixel((x, y)) > 120 else b"\0\x01")
        raw.extend(b"\0\0")
    start = pack("HHBHBBBB", 1280, 720, 16, 0, 128, 0, 0, 1) + pack("HBBHH", 0, 0, 0, 200, 600)
    window = pack("BBHHHH", 1, 0, 200, 600, width, height)
    palette = bytes([0, 0, 0, 16, 128, 128, 0, 1, 235, 128, 128, 255])
    obj = pack("HBB", 0, 0, 192) + (len(raw) + 4).to_bytes(3, 'big') + pack("HH", width, height) + raw
    stop = pack("HHBHBBBB", 1280, 720, 16, 1, 0, 0, 0, 0)
    return (segment(1, 22, start) + segment(1, 23, window) + segment(1, 20, palette) + segment(1, 21, obj)
            + segment(1, 128, b"") + segment(3, 22, stop) + segment(3, 128, b""))


def verify(panel, folder):
    import certifi
    import tesserocr
    from unittest.mock import patch
    from desktop.library import discover, probe
    from desktop.translation import Budget, data_folder, process

    assert Path(certifi.where()).is_file()
    with tesserocr.PyTessBaseAPI(lang="slv", path=str(data_folder())) as engine:
        assert engine.GetInitLanguagesAsString() == "slv"
    test = folder / "bitmap"
    test.mkdir()
    (test / "Example.mkv").touch()
    sup = test / "Example.en.sup"
    sup.write_bytes(synthetic_pgs())
    assert probe(sup)[0].bitmap
    panel.work, warnings = discover(test, folder / "cache", Event(), embedded=False)
    panel.refresh()
    panel.select_all()
    assert not warnings and panel.selected == {0}
    assert panel.work[0].state == "OCR + translate"
    args = dict(key="test-only", model="test-model", budget=Budget(1),
                directory=folder / "cache", cancel=Event(), report=lambda _: None)
    with patch("desktop.translation.request_gemini", return_value=["Dobro jutro!"]) as mock:
        output = process(panel.work[0], **args)
        assert mock.call_args.args[2] == [{"index": "0", "content": "Good morning!"}]
        assert output.read_text(encoding="utf-8").strip().endswith("Dobro jutro!")
        assert "00:00:01,000 --> 00:00:03,000" in output.read_text(encoding="utf-8")
    panel.refresh()
    _check_handoff(panel, folder)


def _check_handoff(panel, folder):
    """Verify that a manual match is available to translate without choosing a second folder."""
    from unittest.mock import patch
    from desktop.organizer import scan
    workspace = panel.workspace
    organizer = workspace.organizer
    media = folder / "matches"
    media.mkdir()
    (media / "Example.mkv").touch()
    (media / "dialogue.srt").write_text("1\n00:00:01,000 --> 00:00:02,000\nHello!\n", encoding="utf-8")
    panel.directory = folder / "cache"
    panel.embedded.set(False)
    workspace.folder.set(str(media))

    def wait():
        deadline = monotonic() + 10
        workspace.book.update()
        while organizer.busy or panel.busy:
            if monotonic() > deadline:
                raise TimeoutError("Desktop task exceeded the test timeout")
            workspace.book.update()
            sleep(0.01)
        workspace.book.update()

    with patch("desktop.workspace.scan", wraps=scan) as scans, \
            patch("tkinter.messagebox.askokcancel", return_value=True), \
            patch("tkinter.messagebox.showinfo"), patch("tkinter.messagebox.showwarning") as warn, \
            patch("desktop.translation.request_gemini", return_value=["Živjo!"]) as send:
        workspace.activate()
        wait()
        assert panel.work[0].state == "No English"
        panel.rows.selection_set("0")
        wait()
        panel.match_file()
        wait()
        assert scans.call_count == 1
        organizer.rows.selection_set("0")
        wait()
        assert organizer.video.current() == 1
        organizer.lang.current(next(i for i, (_, code) in enumerate(organizer.languages, 1) if code == "en"))
        organizer.edit()
        organizer.select_all()
        organizer.write()
        wait()
        assert (media / "Example.en.srt").is_file()
        workspace.back_to_translations()
        wait()
        assert panel.work[0].state == "Translate" and scans.call_count == 2
        panel.key.set("test-only")
        panel.select_all()
        panel.start()
        wait()
        assert send.call_count == 1 and not warn.called
        assert "Živjo!" in (media / "Example.sl.srt").read_text(encoding="utf-8")
        workspace.rescan()
        wait()
        assert panel.work[0].state == "Slovenian"
