"""Desktop translation tab. All media and network work is serialized off the UI thread."""

from collections import Counter
from queue import Empty, Queue
import threading
import tkinter as tk
from tkinter import messagebox, ttk

from desktop.library import LANGUAGE, READY, Track, discover
from desktop.organizer import _signature
from desktop.translation import Budget, Pause, cache_folder, credentials, process


class TranslationPanel:
    def __init__(self, workspace):
        self.workspace = workspace
        self.notebook = workspace.book
        self.parent = parent = workspace.translate
        self.work = []
        self.selected = set()
        self.cancel = threading.Event()
        self.messages = Queue()
        self.busy = False
        self.directory = cache_folder()
        self.folder = workspace.folder
        self.recursive = workspace.recursive
        self.embedded = tk.BooleanVar(value=True)
        self.filter = tk.StringVar(value="Missing Slovenian")
        self.query = tk.StringVar()
        self.status = tk.StringVar(value="Choose a folder to find missing Slovenian subtitles.")
        self.detail = tk.StringVar(value="Scans are read-only. Only checked videos can receive new files.")
        self.job_status = tk.StringVar(value="English → Slovenian   ·   Local OCR when needed")
        key, model = credentials()
        self.key = tk.StringVar(value=key)
        self.model = tk.StringVar(value=model)
        self.limit = tk.StringVar(value="10")
        self.filters = ("Missing Slovenian", "All videos", "Ready", "OCR + translate",
                        "Slovenian", "No English", "Review", "Created")

        main = ttk.Frame(parent, padding=(20, 12))
        main.pack(fill="both", expand=True)
        row = ttk.Frame(main)
        row.pack(fill="x", pady=(0, 8))
        self.check_tracks = ttk.Checkbutton(row, text="Check embedded subtitles", variable=self.embedded,
                                            command=workspace.rescan_if_selected)
        self.check_tracks.pack(side="left")
        ttk.Label(row, text="Downloads, torrents and extras are skipped", foreground="#536975").pack(side="right")

        bar = ttk.Frame(main)
        bar.pack(fill="x", pady=(0, 7))
        ttk.Label(bar, textvariable=self.status, font=("Segoe UI Semibold", 10)).pack(side="left")
        self.view = ttk.Combobox(bar, textvariable=self.filter, state="readonly", width=19, values=self.filters)
        self.view.pack(side="right")
        self.view.bind("<<ComboboxSelected>>", lambda _: self.refresh())
        self.search = ttk.Entry(bar, width=17, textvariable=self.query)
        self.search.pack(side="right", padx=(5, 10), ipady=3)
        ttk.Label(bar, text="Find").pack(side="right")
        table = ttk.Frame(main)
        table.pack(fill="both", expand=True)
        self.rows = ttk.Treeview(table, columns=("pick", "video", "source", "action"), show="headings",
                                 selectmode="browse")
        for code, label, size in (("pick", "Select", 65), ("video", "Video", 414),
                                  ("source", "Subtitle source", 210), ("action", "Status", 170)):
            self.rows.heading(code, text=label, anchor="w")
            self.rows.column(code, width=size, stretch=code == "video", minwidth=55)
        scroll = ttk.Scrollbar(table, orient="vertical", command=self.rows.yview)
        scroll.pack(side="right", fill="y")
        self.rows.configure(yscrollcommand=scroll.set)
        self.rows.pack(side="left", fill="both", expand=True)
        self.rows.bind("<<TreeviewSelect>>", lambda _: self.inspect())
        self.rows.bind("<ButtonRelease-1>", self.click)
        self.rows.bind("<space>", lambda _: self.toggle(self.current()))
        for state, color in {"Translate": "#00665d", "OCR + translate": "#185a94", "Created": "#00665d",
                             "Review": "#8f5413", "No English": "#905017", "Slovenian": "#536975"}.items():
            self.rows.tag_configure(state, foreground=color)

        self.note = ttk.Label(main, textvariable=self.detail, foreground="#395462", wraplength=890)
        self.note.pack(anchor="w", fill="x", pady=(6, 5))
        self.note.bind("<Configure>", lambda e: self.note.configure(wraplength=max(100, e.width - 6)))
        selection = ttk.Frame(main)
        selection.pack(fill="x")
        self.all = ttk.Button(selection, text="Select ready", command=self.select_all)
        self.all.pack(side="left")
        self.none = ttk.Button(selection, text="Clear", command=self.clear)
        self.none.pack(side="left", padx=6)
        self.match = ttk.Button(selection, text="Match subtitle file…", command=self.match_file)
        self.match.pack(side="left", padx=5)
        self.export = ttk.Button(selection, text="Save source SRT locally", command=lambda: self.start(local=True))
        self.export.pack(side="right")

        options = ttk.LabelFrame(main, text=" Gemini ", padding=(10, 7))
        options.pack(fill="x", pady=(10, 7))
        ttk.Label(options, text="API key").grid(row=0, column=0, sticky="w")
        self.secret = ttk.Entry(options, textvariable=self.key, show="•", width=22)
        self.secret.grid(row=0, column=1, padx=(6, 14), sticky="ew", ipady=3)
        ttk.Label(options, text="Model").grid(row=0, column=2)
        self.model_box = ttk.Entry(options, textvariable=self.model, width=24)
        self.model_box.grid(row=0, column=3, padx=(6, 14), sticky="ew", ipady=3)
        ttk.Label(options, text="Max requests per run").grid(row=0, column=4)
        self.max_requests = ttk.Spinbox(options, from_=1, to=1000, width=5, textvariable=self.limit)
        self.max_requests.grid(row=0, column=5, padx=(6, 0), ipady=3)
        options.columnconfigure(1, weight=1)
        options.columnconfigure(3, weight=1)
        ttk.Label(options, text="Typed keys stay in memory. Up to 200 cues per request. Incomplete translations resume on the next run.",
                  foreground="#526871").grid(row=1, column=0, columnspan=6, pady=(5, 0), sticky="w")
        footer = ttk.Frame(main)
        footer.pack(fill="x")
        self.apply = ttk.Button(footer, style="Primary.TButton", command=self.start)
        self.apply.pack(side="right")
        self.stop = ttk.Button(footer, text="Stop", command=self.stop_work)
        self.stop.pack(side="right", padx=6)
        ttk.Label(footer, textvariable=self.job_status, wraplength=540).pack(side="left", fill="x", expand=True)
        self.query.trace_add("write", lambda *_: self.refresh())
        self.buttons()

    def invalidate(self):
        if self.busy:
            return
        self.work.clear()
        self.selected.clear()
        self.rows.delete(*self.rows.get_children())
        self.status.set("Scan to check this folder.")
        self.detail.set("Embedded checks are off. Only external subtitles will count." if not self.embedded.get()
                        else "Scan checks filenames and embedded track information.")
        self.buttons()

    def match_file(self):
        index = self.current()
        if index is not None:
            self.workspace.match_file(self.work[index].video)

    def stop_work(self):
        self.cancel.set()
        self.stop.configure(state="disabled")
        self.job_status.set("Stopping after the current read or Gemini response…")

    def scan(self):
        if self.busy:
            return
        folder = self.folder.get().strip().strip('"')
        if not folder:
            return self.workspace.choose()
        self.invalidate()
        self.query.set("")
        self.filter.set("Missing Slovenian")
        recurse, embedded = self.recursive.get(), self.embedded.get()
        self.status.set("Scanning…")
        self.background(lambda: discover(folder, self.directory, self.cancel, self.report,
                                         recursive=recurse, embedded=embedded,
                                         inventory=self.workspace.inventory(folder, recurse, self.cancel)), scanning=True)

    def report(self, text):
        self.messages.put(("progress", text))

    def background(self, task, scanning=False):
        self.busy = True
        self.workspace.busy(True)
        self.cancel.clear()
        self.notebook.tab(1, state="disabled")
        self.buttons()
        def run():
            try:
                result = task()
                self.messages.put(("scan" if scanning else "done", result))
            except Exception as error:
                self.messages.put(("error", error))
        threading.Thread(target=run, daemon=True).start()
        self.parent.after(75, self.poll)

    def poll(self):
        try:
            while True:
                event, value = self.messages.get_nowait()
                if event == "progress":
                    self.job_status.set(value)
                else:
                    break
        except Empty:
            self.parent.after(75, self.poll)
            return
        self.busy = False
        self.workspace.busy(False)
        self.notebook.tab(1, state="normal")
        if event == "scan":
            self.work, warnings = value
            self.refresh()
            self.job_status.set("Scan complete. Check the rows to translate." if self.work else "No supported videos found.")
            if warnings:
                messagebox.showwarning("Some files could not be checked", "\n".join(warnings[:6]), parent=self.parent)
        elif event == "error":
            self.status.set("Stopped" if isinstance(value, InterruptedError) else "Could not finish")
            self.job_status.set(str(value))
        else:
            saved, failures, reason, calls = value
            if saved:
                self.workspace.files_changed(0)
            self.selected = {i for i in self.selected if self.work[i].state in READY}
            self.refresh()
            status = f"{saved} saved · {calls} Gemini requests · {len(failures)} skipped"
            self.job_status.set(status)
            lines = [text for text in [status, reason, *failures[:5]] if text]
            show = messagebox.showwarning if failures or reason else messagebox.showinfo
            show("Run paused" if reason else "Finished", "\n\n".join(lines), parent=self.parent)
        self.buttons()

    def refresh(self):
        if self.busy:
            return
        self.rows.delete(*self.rows.get_children())
        counts = Counter(w.state for w in self.work)
        wanted, query = self.filter.get(), self.query.get().strip().casefold()
        for i, item in enumerate(self.work):
            ready = item.state in READY
            visible = (wanted == "All videos" or wanted == item.state or (wanted == "Ready" and ready)
                       or (wanted == "Missing Slovenian" and item.state not in ("Slovenian", "Created")))
            title = str(item.video.relative_to(item.root))
            if not visible or query not in title.casefold():
                continue
            check = ("[x]" if i in self.selected else "[  ]") if ready else "—"
            source = (item.track.language.upper() + " · " + item.track.label) if item.track else "—"
            self.rows.insert("", "end", iid=str(i), values=(check, title, source, item.state), tags=(item.state,))
        complete = counts["Slovenian"] + counts["Created"]
        ready = sum(counts[k] for k in READY)
        self.status.set(f"{len(self.work)} videos   ·   {complete} have Slovenian   ·   {ready} ready")
        self.detail.set("Click a Select box, or choose Select ready for all visible matches." if self.rows.get_children()
                        else "No matches in this view. Try All videos or clear the search.")
        self.buttons()

    def current(self):
        rows = self.rows.selection()
        return int(rows[0]) if rows and not self.busy else None

    def inspect(self):
        i = self.current()
        if i is not None:
            row = self.work[i]
            name = row.track.sidecar.name if row.track and row.track.sidecar else row.video.name
            self.detail.set(row.note + "   " + name + ("  →  " + row.destination().name if row.state in READY else ""))
        self.buttons()

    def click(self, event):
        row = self.rows.identify_row(event.y)
        if row and self.rows.identify_column(event.x) == "#1":
            self.toggle(int(row))

    def toggle(self, index):
        if self.busy or index is None or self.work[index].state not in READY:
            return
        self.selected.symmetric_difference_update({index})
        self.rows.set(str(index), "pick", "[x]" if index in self.selected else "[  ]")
        self.buttons()

    def select_all(self):
        for row in self.rows.get_children():
            if self.work[int(row)].state in READY:
                self.selected.add(int(row))
                self.rows.set(row, "pick", "[x]")
        self.buttons()

    def clear(self):
        self.selected.clear()
        self.refresh()

    def buttons(self):
        for field in (self.check_tracks, self.search,
                      self.secret, self.model_box, self.max_requests):
            field.configure(state="disabled" if self.busy else "normal")
        self.view.configure(state="disabled" if self.busy else "readonly")
        self.stop.configure(state="normal" if self.busy and not self.cancel.is_set() else "disabled")
        self.all.configure(state="normal" if self.work and not self.busy else "disabled")
        self.none.configure(state="normal" if self.selected and not self.busy else "disabled")
        self.apply.configure(text=f"Translate selected ({len(self.selected)})",
                             state="normal" if self.selected and not self.busy else "disabled")
        i = self.current()
        item = self.work[i] if i is not None else None
        self.match.configure(state="normal" if item else "disabled")
        enabled = item and item.local_export
        self.export.configure(state="normal" if enabled else "disabled",
                              text=(f"Save {LANGUAGE[item.track.language]} SRT without Gemini" if enabled
                                    else "Save source SRT without Gemini"))

    def start(self, local=False):
        if self.busy:
            return
        key = self.key.get().strip()
        model = self.model.get().strip()
        if local:
            i = self.current()
            if i is None or not self.work[i].local_export:
                return
            chosen = [self.work[i]]
            budget = Budget(0)
            item = chosen[0]
            text = (f"Save {item.destination(item.track.language).name} next to the video?\n\n"
                    "This uses local extraction or OCR only. Existing files are kept.")
        else:
            if not self.selected:
                return
            if not key:
                self.secret.focus_set()
                return messagebox.showinfo("Gemini key needed", "Enter your Google AI Studio API key first.",
                                           parent=self.parent)
            maximum = self.limit.get().strip()
            if not maximum.isdigit() or len(maximum) > 4 or not 1 <= int(maximum) <= 1000:
                return messagebox.showwarning("Request limit", "Enter a request limit from 1 to 1000.",
                                              parent=self.parent)
            budget = Budget(int(maximum))
            chosen = [self.work[i] for i in sorted(self.selected)]
            count = sum(item.track.bitmap for item in chosen)
            text = (f"Translate {len(chosen)} checked videos into Slovenian using {model}?\n\n"
                    f"{count} require local OCR. Up to {budget.limit} Gemini requests in this run. "
                    "Each video may take several requests. Your project may be billed.\n\n"
                    "Only English subtitle text and cue IDs are sent to Google. Completed SRT files are saved "
                    "next to the videos. Originals are kept. Unfinished progress stays on this PC.\n\n"
                    "Includes checked rows hidden by filters.")
        if not messagebox.askokcancel("Confirm subtitle export", text, parent=self.parent):
            return

        def run():
            saved, failures, reason = 0, [], ""
            for index, row in enumerate(chosen, 1):
                prefix = f"{index}/{len(chosen)} · "
                self.report(prefix + row.video.name)
                try:
                    output = process(row, key=key, model=model, budget=budget, directory=self.directory,
                                     cancel=self.cancel, report=lambda message: self.report(prefix + message),
                                     local=local)
                except Pause as error:
                    reason = str(error)
                    break
                except Exception as error:
                    failures.append(f"{row.video.name} — {error}")
                    row.note = str(error)
                    continue
                saved += 1
                row.note = f"Saved {output.name}."
                if local:
                    # Use the verified OCR/text export next, instead of reading the whole video again.
                    try:
                        row.track = Track(row.track.language, "srt", sdh=row.track.sdh,
                                          sidecar=output, signature=_signature(output.lstat()))
                        if row.track.language == "en":
                            row.state = "Translate"
                    except OSError:
                        row.state = "Review"
                        row.note = "Could not verify the new file. Scan again."
                else:
                    row.state = "Created"
            return saved, failures, reason, budget.used
        self.background(run)
