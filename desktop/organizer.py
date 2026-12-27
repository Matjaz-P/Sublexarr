"""Read-only planning and explicit, non-destructive subtitle export."""

import csv
from collections import Counter, defaultdict
from dataclasses import dataclass
import os
from pathlib import Path
import re
import stat
from tempfile import NamedTemporaryFile
from threading import Event
import unicodedata

import pysubs2

VIDEO = {".mkv", ".mp4", ".m4v", ".avi", ".mov", ".webm", ".ts", ".m2ts"}
SUBTITLES = {".srt", ".ass", ".ssa", ".vtt"}
SUBDIRS = {"subs", "subtitles"}
FLAGS = {"synced": "synced", "sdh": "sdh", "cc": "cc", "forced": "forced", "foreign": "forced", "default": "default"}
MAX_BYTES = 10 * 1024 * 1024


def _languages():
    table = Path(__file__).with_name("iso-639-3.tab")
    if not table.exists():
        table = Path(__file__).resolve().parents[1] / "libs/babelfish/data/iso-639-3.tab"
    codes = {}
    aliases = {"slovene": "sl", "slovenščina": "sl", "angleščina": "en"}
    with table.open(encoding="utf-8-sig") as file:
        for record in csv.DictReader(file, delimiter="\t"):
            code = record["Part1"]
            if not code:
                continue
            codes[code] = record["Ref_Name"]
            for field in ("Id", "Part2B", "Part2T", "Part1", "Ref_Name"):
                if record[field]:
                    aliases[record[field].casefold()] = code
    return codes, aliases


LANGUAGES, ALIASES = _languages()


def _key(title):
    return re.sub(r"[\s._-]+", " ", unicodedata.normalize("NFC", title).casefold()).strip()


def _parts(stem):
    """Only parse complete suffixes, never guess a language from dialogue."""
    parts = _key(stem).split()
    flags = []
    code = None
    while parts:
        word = parts[-1]
        if len(parts) > 1 and (parts[-2], word) in {
            ("sl", "si"), ("en", "us"), ("en", "gb"), ("en", "uk"), ("en", "au"), ("en", "ca")
        } and code is None:
            parts.pop()
            code = parts.pop()
            continue
        if word in FLAGS:
            flags.append(FLAGS[word])
        elif word == "hi" and (code or (len(parts) > 1 and parts[-2] in ALIASES)):
            flags.append("sdh")
        elif code is None and word in ALIASES:
            code = ALIASES[word]
        else:
            break
        parts.pop()
    return " ".join(parts), code, tuple(sorted(set(flags)))


def _signature(info):
    # Windows DirEntry.stat reports zero for device and inode. Keep the
    # directory enumeration cheap on SMB by comparing available metadata.
    identity = () if os.name == "nt" else (info.st_dev, info.st_ino)
    return identity + (info.st_size, info.st_mtime_ns)


def _link(info):
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


@dataclass
class Entry:
    source: Path
    signature: tuple
    choices: tuple[Path, ...]
    video: Path | None
    language: str | None
    flags: tuple[str, ...]
    state: str = "Review"
    note: str = ""

    @property
    def output(self):
        if self.video is None or self.language not in LANGUAGES:
            return None
        name = ".".join([self.video.stem, self.language, *self.flags, "srt"])
        return self.video.with_name(name)


@dataclass
class Plan:
    root: Path
    videos: dict[Path, tuple]
    entries: list[Entry]
    existing: set[str]
    warnings: list[str]

    def refresh(self):
        """Detect competing outputs before enabling any writes."""
        counts = Counter(str(e.output).casefold() for e in self.entries if e.output and e.state != "Created")
        for entry in self.entries:
            if entry.state == "Created":
                continue
            target = entry.output
            if not entry.choices:
                entry.state, entry.note = "Unmatched", "No video in this folder or its subtitle parent."
            elif not target:
                entry.state, entry.note = "Review", "Choose the video and language before exporting."
            elif entry.source == target:
                entry.state, entry.note = "Existing", "Already named for this video."
            elif str(target).casefold() in self.existing:
                entry.state, entry.note = "Existing", "The destination already exists. It will be kept."
            elif counts[str(target).casefold()] > 1:
                entry.state, entry.note = "Conflict", "Several subtitles have the same target. Choose a different match or skip one."
            else:
                entry.state = "Ready"
                entry.note = "Copy SRT" if entry.source.suffix.lower() == ".srt" else "Convert to UTF-8 SRT"

    def write(self, entry):
        """Revalidate the selected pair and create exactly one new sidecar."""
        if (entry.state != "Ready" or not entry.output or entry.video not in self.videos
                or entry.video not in entry.choices):
            raise ValueError("This match is not ready.")
        source, target = entry.source, entry.output
        check_file(self.root, entry.video, self.videos[entry.video])
        check_file(self.root, source, entry.signature)
        data = read_file(source, entry.signature)
        text = data.decode("utf-8-sig")
        subs = pysubs2.SSAFile.from_string(text, format_=source.suffix[1:].lower())
        subs.events = [cue for cue in subs.get_text_events() if cue.plaintext.strip()]
        if not subs:
            raise ValueError("No readable cues found.")
        payload = data if source.suffix.lower() == ".srt" else subs.to_string("srt").encode("utf-8")
        if not payload.strip():
            raise ValueError("Conversion produced an empty file.")
        publish(target, payload)
        self.existing.add(str(target).casefold())
        entry.state, entry.note = "Created", "New SRT saved. Original kept."
        return target


def check_file(root, path, signature):
    info = path.lstat()
    if (_link(info) or not stat.S_ISREG(info.st_mode) or _signature(info) != signature
            or not path.resolve(strict=True).is_relative_to(root)):
        raise ValueError("The file or its location changed. Scan again.")


def read_file(source, signature):
    with source.open("rb") as file:
        if not os.path.samestat(source.stat(), os.fstat(file.fileno())):
            raise ValueError("The source changed. Scan again.")
        data = file.read(MAX_BYTES + 1)
        if _signature(os.fstat(file.fileno())) != signature:
            raise ValueError("The source changed. Scan again.")
    if len(data) > MAX_BYTES:
        raise ValueError("Subtitle exceeds the 10 MiB limit.")
    return data


def publish(target, payload, *, video_mode=None):
    # Publish only a complete file. Neither operation overwrites a concurrent arrival.
    file = NamedTemporaryFile(dir=target.parent, suffix=".tmp", delete=False)
    temp = Path(file.name)
    try:
        with file:
            file.write(payload)
            if video_mode is not None and os.name != "nt":
                # A media player may run under a different user. Grant read
                # access only where the video already grants it.
                os.fchmod(file.fileno(), 0o600 | (video_mode & 0o044))
        if os.name == "nt":
            os.rename(temp, target)
        else:
            os.link(temp, target)
    finally:
        temp.unlink(missing_ok=True)


def scan(directory, recursive=True, cancel=None, *, extra_formats=(), skip_dirs=(), max_files=None):
    """Enumerate file names and metadata once. No media or subtitle bodies are read."""
    root = Path(directory).resolve(strict=True)
    if not root.is_dir():
        raise NotADirectoryError(root)
    cancel = cancel or Event()
    formats = VIDEO | SUBTITLES | set(extra_formats)
    pending = [root]
    videos, subtitles = {}, {}
    groups = defaultdict(list)
    by_name = defaultdict(list)
    existing, warnings = set(), []
    while pending:
        folder = pending.pop()
        if cancel.is_set():
            raise InterruptedError("Scan cancelled")
        try:
            with os.scandir(folder) as files:
                for file in files:
                    if cancel.is_set():
                        raise InterruptedError("Scan cancelled")
                    if file.name.startswith(".") or file.is_symlink():
                        continue
                    path = Path(file.path)
                    try:
                        if file.is_dir(follow_symlinks=False):
                            if recursive and file.name.casefold() not in skip_dirs and not _link(file.stat(follow_symlinks=False)):
                                pending.append(path)
                            continue
                        ext = path.suffix.casefold()
                        if ext not in formats:
                            continue
                        info = file.stat(follow_symlinks=False)
                        if _link(info) or not stat.S_ISREG(info.st_mode):
                            continue
                        if max_files is not None and len(videos) + len(subtitles) >= max_files:
                            raise ValueError("Too many media files. Choose a smaller subfolder.")
                        if ext in VIDEO:
                            videos[path] = _signature(info)
                            groups[folder].append(path)
                            by_name[folder, _key(path.stem)].append(path)
                        else:
                            subtitles[path] = _signature(info)
                            existing.add(str(path).casefold())
                    except OSError as error:
                        warnings.append(str(error))
        except InterruptedError:
            raise
        except OSError as error:
            warnings.append(str(error))

    choices = {folder: tuple(sorted(paths)) for folder, paths in groups.items()}
    plan = Plan(root, videos, [], existing, warnings)
    for path, signature in sorted(subtitles.items()):
        folder = path.parent
        if folder not in choices and folder.name.casefold() in SUBDIRS and folder != root:
            folder = folder.parent
        title, code, flags = _parts(path.stem)
        # A video title itself can end in a language word (e.g. "Speak English").
        complete = by_name.get((folder, _key(path.stem)), [])
        if complete:
            title, code, flags = _key(path.stem), None, ()
        matches = by_name.get((folder, title), [])
        video = matches[0] if title and len(matches) == 1 else None
        plan.entries.append(Entry(path, signature, choices.get(folder, ()), video, code, flags))
    plan.refresh()
    return plan
