"""Discover missing full Slovenian tracks without requiring a media manager."""

from collections import Counter, defaultdict
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import re
import sqlite3

from desktop.organizer import ALIASES, SUBDIRS, _parts, check_file, scan

SKIP_DIRS = {"torrent", "torrents", "downloads", "incomplete", "sample", "samples", "extras",
             "trailers", "featurettes", "behind the scenes", "lost+found", "$recycle.bin", "@eadir", "#recycle"}
BITMAP = {"pgssub", "dvdsub", "dvbsub", "hdmv_pgs_subtitle", "dvd_subtitle", "dvb_subtitle"}
TEXT = {"srt", "subrip", "ssa", "ass", "mov_text", "webvtt", "text"}
NON_DIALOGUE = re.compile(r"\b(forced|commentary|signs?|songs?|karaoke|foreign only|foreign parts|lyrics)\b", re.I)
LANGUAGE = {"en": "English", "sl": "Slovenian"}
READY = {"Translate", "OCR + translate"}


@dataclass(frozen=True)
class Track:
    language: str
    codec: str
    index: int | None = None
    sdh: bool = False
    partial: bool = False
    sidecar: Path | None = None
    signature: tuple = ()

    @property
    def bitmap(self):
        return self.codec in BITMAP

    @property
    def label(self):
        origin = "File" if self.sidecar else f"Track {self.index}"
        codec = {"pgssub": "PGS", "dvdsub": "VobSub", "dvbsub": "DVB"}.get(self.codec, self.codec.upper())
        return f"{origin} · {codec}" + (" · SDH" if self.sdh else "")

    @property
    def rank(self):
        # Prefer readable English text over CPU-intensive OCR, then local sidecars.
        return self.bitmap, not bool(self.sidecar), self.sdh, self.codec != "srt", self.index or 0


@dataclass
class Work:
    root: Path
    video: Path
    signature: tuple
    state: str
    note: str
    track: Track | None = None

    def destination(self, language="sl"):
        flag = ".sdh" if self.track and self.track.sdh else ""
        return self.video.with_name(f"{self.video.stem}.{language}{flag}.srt")

    def verify(self):
        check_file(self.root, self.video, self.signature)
        if self.track and self.track.sidecar:
            check_file(self.root, self.track.sidecar, self.track.signature)

    @property
    def local_export(self):
        return (self.track is not None and (self.track.codec in TEXT or self.track.bitmap)
                and (not self.track.sidecar or self.track.bitmap) and self.state in READY | {"Slovenian"})


def cache_id(*fields):
    return hashlib.sha256(json.dumps(fields, default=str).encode()).hexdigest()


def probe(video):
    import av
    tracks = []
    # Header inspection only. Decode packets only during a selected extraction.
    with av.open(str(video), options={"protocol_whitelist": "file", "probesize": "1048576",
                                     "analyzeduration": "1000000"}) as media:
        for stream in media.streams.subtitles:
            meta = stream.metadata
            name = meta.get("title", "") or meta.get("handler_name", "")
            code = re.split("[-_]", meta.get("language", "").lower())[0]
            lang = ALIASES.get(code)
            if code in ("", "und"):
                lang = ALIASES.get(re.split(r"[\s.(\[]", name.strip().casefold())[0])
            flags = stream.disposition
            forced = bool(flags & (av.stream.Disposition.forced | av.stream.Disposition.comment |
                                   av.stream.Disposition.lyrics | av.stream.Disposition.karaoke))
            hi = bool(flags & av.stream.Disposition.hearing_impaired or
                      re.search(r"\b(sdh|hi|cc|hearing impaired)\b", name, re.I))
            codec = stream.codec_context.name if stream.codec_context else "unknown"
            tracks.append(Track(lang or "und", codec, stream.index, hi, forced or bool(NON_DIALOGUE.search(name))))
    return tracks


class TrackCache:
    """Local header cache keyed by file identity. Never store media or keys."""

    def __init__(self, folder):
        folder.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(folder / "tracks.sqlite3")
        self.db.execute("CREATE TABLE IF NOT EXISTS tracks (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")

    def get(self, video, signature):
        key = cache_id("tracks-v1", video, signature)
        row = self.db.execute("SELECT payload FROM tracks WHERE id=?", (key,)).fetchone()
        if row:
            return [Track(*values) for values in json.loads(row[0])]
        tracks = probe(video)
        data = [[t.language, t.codec, t.index, t.sdh, t.partial] for t in tracks]
        with self.db:
            self.db.execute("INSERT OR REPLACE INTO tracks VALUES (?,?)", (key, json.dumps(data)))
        return tracks

    def close(self):
        self.db.close()


def _external(entry):
    ext = entry.source.suffix.lower()
    return Track(entry.language, "pgssub" if ext == ".sup" else ext[1:],
                 0 if ext == ".sup" else None, bool({"sdh", "cc"} & set(entry.flags)),
                 "forced" in entry.flags, entry.source, entry.signature)


def _classify(root, video, signature, tracks):
    full = [t for t in tracks if not t.partial]
    sl = [t for t in full if t.language == "sl"]
    if sl:
        best = min(sl, key=lambda t: (t.codec not in TEXT | BITMAP, t.rank))
        return Work(root, video, signature, "Slovenian", "Full Slovenian subtitles already available.", best)
    english = [t for t in full if t.language == "en" and t.codec in TEXT | BITMAP]
    if not english:
        reason = "No supported, language-tagged English source."
        if any(t.partial and t.language == "en" for t in tracks):
            reason = "Only partial or commentary English tracks found."
        return Work(root, video, signature, "No English", reason)
    chosen = min(english, key=lambda t: t.rank)
    state = "OCR + translate" if chosen.bitmap else "Translate"
    note = "Local OCR, then English text to Gemini." if chosen.bitmap else "English text to Gemini."
    if any(t.language == "sl" and t.partial for t in tracks):
        note = "Only partial Slovenian subtitles found. " + note
    return Work(root, video, signature, state, note, chosen)


def discover(folder, cache_dir, cancel, progress=lambda message: None, *, recursive=True, embedded=True, inventory=None):
    """One row per video. Never read or write an API credential in a scan."""
    progress("Finding videos and subtitle files…")
    if inventory is None:
        inventory = scan(folder, recursive, cancel, extra_formats={".sup"}, skip_dirs=SKIP_DIRS)
    by_video = defaultdict(list)
    for entry in inventory.entries:
        video = entry.video
        if not video and len(entry.choices) == 1 and entry.source.parent.name.lower() in SUBDIRS:
            # Untitled language-only files in a movie's Subs/ folder.
            if not _parts(entry.source.stem)[0]:
                video = entry.choices[0]
        if video and entry.language in LANGUAGE and entry.signature[-2]:
            by_video[video].append(_external(entry))

    work = []
    stems = Counter(str(v.with_suffix("")).casefold() for v in inventory.videos)
    cache = TrackCache(cache_dir) if embedded else None
    try:
        for i, (video, signature) in enumerate(sorted(inventory.videos.items()), 1):
            if cancel.is_set():
                raise InterruptedError("Scan cancelled")
            progress(f"Checking {i} of {len(inventory.videos)} · {video.name}")
            if stems[str(video.with_suffix("")).casefold()] != 1:
                work.append(Work(inventory.root, video, signature, "Review", "Several videos share this filename."))
                continue
            tracks = by_video[video]
            if cache and not any(t.language == "sl" and not t.partial for t in tracks):
                try:
                    tracks.extend(cache.get(video, signature))
                except (OSError, ValueError, RuntimeError) as error:
                    work.append(Work(inventory.root, video, signature, "Review",
                                     f"Could not inspect embedded tracks ({type(error).__name__})."))
                    continue
            row = _classify(inventory.root, video, signature, tracks)
            if row.state in READY and str(row.destination()).casefold() in inventory.existing:
                row.state, row.note = "Review", "A destination already exists. It will be kept."
            work.append(row)
    finally:
        if cache:
            cache.close()
    return work, inventory.warnings
