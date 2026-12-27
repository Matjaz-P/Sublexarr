"""Shared folder, read-only inventory and navigation for both desktop tasks."""

from dataclasses import replace
from pathlib import Path
import tkinter as tk
from tkinter import filedialog, ttk

from desktop.library import SKIP_DIRS
from desktop.organizer import scan


class Workspace:
    def __init__(self, root):
        self.folder = tk.StringVar()
        self.recursive = tk.BooleanVar(value=True)
        self.snapshot = None
        self.dirty = [True, True]
        header = tk.Frame(root, bg="#102f39", padx=20, pady=10)
        header.pack(fill="x")
        tk.Label(header, text="Sublexarr", font=("Segoe UI Semibold", 17), fg="#85f5d4",
                 bg="#102f39").pack(side="left")
        tk.Label(header, text="Desktop", bg="#102f39", fg="white").pack(side="left", padx=14)
        tk.Label(header, text="Local files   /   Gemini translation", bg="#102f39", fg="#bcd7d8").pack(side="right")

        toolbar = ttk.Frame(root, padding=(18, 12))
        toolbar.pack(fill="x")
        self.path_box = ttk.Entry(toolbar, textvariable=self.folder)
        self.path_box.pack(side="left", fill="x", expand=True, ipady=4)
        self.path_box.bind("<Return>", lambda _: self.rescan())
        self.browse = ttk.Button(toolbar, text="Choose folder…", command=self.choose)
        self.browse.pack(side="left", padx=8)
        self.deep = ttk.Checkbutton(toolbar, text="Include subfolders", variable=self.recursive,
                                    command=self.rescan_if_selected)
        self.deep.pack(side="left", padx=(0, 10))
        self.start = ttk.Button(toolbar, text="Scan folder", style="Primary.TButton", command=self.rescan)
        self.start.pack(side="right")
        self.book = ttk.Notebook(root)
        self.translate = ttk.Frame(self.book)
        self.organize = ttk.Frame(self.book)
        self.book.add(self.translate, text="Find Slovenian subtitles")
        self.book.add(self.organize, text="Organize files")
        self.book.pack(fill="both", expand=True)

    def attach(self, translation, organizer):
        self.translation = translation
        self.organizer = organizer
        self.folder.trace_add("write", lambda *_: self.invalidate())
        self.book.bind("<<NotebookTabChanged>>", lambda _: self.activate())

    def busy(self, active):
        for widget in (self.path_box, self.browse, self.deep, self.start):
            widget.configure(state="disabled" if active else "normal")

    def choose(self):
        path = filedialog.askdirectory(parent=self.book, title="Select a local or NAS media folder", mustexist=True)
        if path:
            self.folder.set(path)
            self.activate()

    def invalidate(self):
        self.snapshot = None
        self.dirty = [True, True]
        self.translation.invalidate()
        self.organizer.invalidate()

    def rescan_if_selected(self):
        if self.folder.get().strip():
            self.rescan()

    def rescan(self):
        if not self.folder.get().strip():
            return self.choose()
        self.invalidate()
        self.activate()

    def activate(self):
        if self.translation.busy or self.organizer.busy or not self.folder.get().strip():
            return
        tab = self.book.index("current")
        if self.dirty[tab]:
            self.dirty[tab] = False
            if tab == 0:
                self.translation.scan()
            else:
                self.organizer.scan_again()

    def files_changed(self, tab):
        self.snapshot = None
        self.dirty[1 - tab] = True

    def inventory(self, directory, recursive, cancel):
        # At most one background task runs. Don't reuse mutable manual matches
        # for automatic translation until an actual file has been published.
        if self.snapshot is None:
            self.snapshot = scan(directory, recursive, cancel, extra_formats={".sup"}, skip_dirs=SKIP_DIRS)
        return self.snapshot

    def organizer_plan(self, directory, recursive, cancel):
        cached = self.inventory(directory, recursive, cancel)
        return replace(cached, existing=set(cached.existing),
                       entries=[replace(e) for e in cached.entries if e.source.suffix.lower() != ".sup"])

    def match_file(self, video: Path):
        self.organizer.filter.set("All files")
        self.organizer.selected.clear()
        self.organizer.focus_video = video
        if not self.dirty[1]:
            self.organizer.refresh()
        self.book.select(1)

    def back_to_translations(self):
        self.book.select(0)
