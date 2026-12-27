"""Small offline preview. Run from the repository with python -m desktop.window."""

from pathlib import Path
from queue import Empty, Queue
import sys
import threading
import tkinter as tk
from tkinter import filedialog, messagebox, ttk

if not getattr(sys, "frozen", False):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "libs"))

from desktop.organizer import LANGUAGES, scan


class Organizer:
    def __init__(self, root):
        self.root = root
        root.title("Sublexarr  ·  Folder organizer")
        root.geometry("1000x660")
        root.minsize(800, 530)
        root.configure(bg="#f5f8fa")
        root.option_add("*Font", "{Segoe UI} 10")
        self.plan = None
        self.busy = False
        self.messages = Queue()
        self.cancel = threading.Event()
        self.selected = set()
        self.filter = tk.StringVar(value="All files")
        self.recursive = tk.BooleanVar(value=True)
        self.location = tk.StringVar(value="No folder selected")
        self.status = tk.StringVar(value="Choose a folder to preview subtitle matches.")
        self.details = tk.StringVar(value="No changes will be made during scanning.")
        self.languages = sorted((name + "  ·  " + code, code) for code, name in LANGUAGES.items())

        style = ttk.Style(root)
        style.theme_use("clam")
        style.configure(".", font=("Segoe UI", 10), background="#f5f8fa", foreground="#172d36")
        style.configure("TButton", padding=(12, 7), background="#ffffff", bordercolor="#cedbdf")
        style.map("TButton", background=[("active", "#e7f3f0")])
        style.configure("Primary.TButton", font=("Segoe UI Semibold", 10), background="#087d73",
                        foreground="white", bordercolor="#087d73")
        style.map("Primary.TButton", background=[("disabled", "#cad7da"), ("active", "#075f59")],
                  foreground=[("disabled", "#445861")])
        style.configure("Treeview", rowheight=32, background="white", borderwidth=0, fieldbackground="white")
        style.map("Treeview", background=[("selected", "#d4f5ee")], foreground=[("selected", "#113335")])
        style.configure("Treeview.Heading", padding=(7, 8), font=("Segoe UI Semibold", 10),
                        relief="flat", background="#e4ecef")
        style.configure("TCombobox", padding=5, arrowsize=14)
        style.map("TCombobox", fieldbackground=[("readonly", "white")])
        header = tk.Frame(root, background="#102f39", padx=23, pady=14)
        header.pack(fill="x")
        tk.Label(header, text="Sublexarr", font=("Segoe UI Semibold", 17), fg="#85f5d4",
                 bg="#102f39").pack(side="left")
        tk.Label(header, text="Folder organizer", fg="white", bg="#102f39").pack(side="left", padx=15)
        tk.Label(header, text="Local only", fg="#bcd7d8", bg="#102f39").pack(side="right")

        main = ttk.Frame(root, padding=(22, 16))
        main.pack(fill="both", expand=True)
        controls = ttk.Frame(main)
        controls.pack(fill="x")
        self.open = ttk.Button(controls, text="Choose folder…", style="Primary.TButton", command=self.choose)
        self.open.pack(side="left")
        self.rescan = ttk.Button(controls, text="Rescan", command=self.scan_again, state="disabled")
        self.rescan.pack(side="left", padx=8)
        self.deep = ttk.Checkbutton(controls, text="Include subfolders", variable=self.recursive,
                                    command=self.scan_again)
        self.deep.pack(side="left", padx=6)
        self.stop = ttk.Button(controls, text="Cancel scan", command=self.cancel.set)
        self.folder = ttk.Label(main, textvariable=self.location, foreground="#526871")
        self.folder.pack(anchor="w", fill="x", pady=(8, 15))
        bar = ttk.Frame(main)
        bar.pack(fill="x", pady=(0, 9))
        ttk.Label(bar, textvariable=self.status, font=("Segoe UI Semibold", 10)).pack(side="left")
        self.view = ttk.Combobox(bar, textvariable=self.filter, state="readonly", width=16,
                                 values=["All files", "Ready", "Review", "Existing", "Conflict", "Unmatched", "Created"])
        self.view.pack(side="right")
        self.view.bind("<<ComboboxSelected>>", lambda _: self.refresh())
        table = ttk.Frame(main)
        table.pack(fill="both", expand=True)
        self.rows = ttk.Treeview(table, columns=("pick", "source", "out", "state"),
                                 show="headings", selectmode="browse")
        for key, title, size in (("pick", "Save", 54), ("source", "Original subtitle", 335),
                                 ("out", "New SRT next to video", 335), ("state", "Status", 111)):
            self.rows.heading(key, text=title, anchor="w")
            self.rows.column(key, width=size, stretch=key in {"source", "out"}, minwidth=46)
        scroll = ttk.Scrollbar(table, orient="vertical", command=self.rows.yview)
        scroll.pack(side="right", fill="y")
        self.rows.configure(yscrollcommand=scroll.set)
        self.rows.pack(side="left", fill="both", expand=True)
        self.rows.bind("<<TreeviewSelect>>", lambda _: self.inspect())
        self.rows.bind("<ButtonRelease-1>", self.click)
        self.rows.bind("<space>", lambda _: self.toggle(self.current()))
        for state, color in {"Ready": "#00665d", "Created": "#00665d", "Review": "#895318",
                             "Conflict": "#b23a40", "Existing": "#6b7781"}.items():
            self.rows.tag_configure(state, foreground=color)

        self.note = ttk.Label(main, textvariable=self.details, wraplength=900, foreground="#405861")
        self.note.pack(anchor="w", fill="x", pady=9)
        edit = ttk.Frame(main)
        edit.pack(fill="x")
        ttk.Label(edit, text="Video").pack(side="left")
        self.video = ttk.Combobox(edit, state="disabled")
        self.video.pack(side="left", fill="x", expand=True, padx=(6, 14))
        ttk.Label(edit, text="Language").pack(side="left")
        self.lang = ttk.Combobox(edit, state="disabled", width=21, values=["Choose language"]+[x[0] for x in self.languages])
        self.lang.pack(side="left", padx=6)
        self.match = ttk.Button(edit, text="Update match", command=self.edit, state="disabled")
        self.match.pack(side="right")
        ttk.Separator(main).pack(fill="x", pady=(16, 11))
        footer = ttk.Frame(main)
        footer.pack(fill="x")
        self.all = ttk.Button(footer, text="Select ready", command=self.select_all, state="disabled")
        self.all.pack(side="left")
        self.none = ttk.Button(footer, text="Clear", command=self.clear, state="disabled")
        self.none.pack(side="left", padx=6)
        self.apply = ttk.Button(footer, text="Create SRT copies", style="Primary.TButton",
                                command=self.write, state="disabled")
        self.apply.pack(side="right")
        ttk.Label(footer, text="Originals stay in place.", foreground="#526871").pack(side="right", padx=10)
        self.root.protocol("WM_DELETE_WINDOW", self.close)

    def close(self):
        if self.busy and self.plan:
            return
        self.cancel.set()
        self.root.destroy()

    def choose(self):
        path = filedialog.askdirectory(parent=self.root, title="Choose a movie or series folder", mustexist=True)
        if path:
            self.location.set(path)
            self.scan_again()

    def scan_again(self):
        if self.busy or self.location.get() == "No folder selected":
            return
        self.plan = None
        self.selected.clear()
        self.filter.set("All files")
        self.cancel.clear()
        self.rows.delete(*self.rows.get_children())
        self.stop.pack(side="right")
        self.status.set("Reading filenames…")
        self.details.set("Video contents are not read during the scan.")
        path, deep = self.location.get(), self.recursive.get()
        self.background(lambda: scan(path, deep, self.cancel))

    def background(self, task):
        self.busy = True
        self.buttons()
        def run():
            try:
                self.messages.put(task())
            except Exception as error:
                self.messages.put(error)
        threading.Thread(target=run, daemon=True).start()
        self.root.after(70, self.poll)

    def poll(self):
        try:
            result = self.messages.get_nowait()
        except Empty:
            self.root.after(70, self.poll)
            return
        self.stop.pack_forget()
        self.busy = False
        if isinstance(result, Exception):
            self.status.set("Scan cancelled" if isinstance(result, InterruptedError) else "Could not finish")
            self.details.set(str(result))
            self.buttons()
            return
        if self.plan is None:
            self.plan = result
            if result.warnings:
                messagebox.showwarning("Some files could not be read", "\n".join(result.warnings[:6]))
        else:
            saved, failed = result
            self.selected.clear()
            self.filter.set("All files")
            messagebox.showinfo("Export complete", f"{saved} created. {len(failed)} skipped.\n" + "\n".join(failed[:6]))
        self.refresh()

    def refresh(self):
        if self.busy or not self.plan:
            return
        self.plan.refresh()
        self.selected = {i for i in self.selected if self.plan.entries[i].state == "Ready"}
        self.rows.delete(*self.rows.get_children())
        entries = self.plan.entries
        for i, entry in enumerate(entries):
            if self.filter.get() not in ("All files", entry.state):
                continue
            label = ("[x]" if i in self.selected else "[  ]") if entry.state == "Ready" else "—"
            source = str(entry.source.relative_to(self.plan.root))
            name = str(entry.output.relative_to(self.plan.root)) if entry.output else "Choose a match"
            self.rows.insert("", "end", iid=str(i), values=(label, source, name, entry.state), tags=(entry.state,))
        ready = sum(e.state == "Ready" for e in entries)
        self.status.set(f"{len(self.plan.videos)} videos    ·    {len(entries)} subtitles    ·    {ready} ready")
        self.details.set("Select a row to inspect the match. Click its Save box to include it." if entries else
                         "No SRT, ASS, SSA or WebVTT subtitles found. Try including subfolders.")
        self.buttons()

    def current(self):
        selected = self.rows.selection()
        return int(selected[0]) if selected and self.plan and not self.busy else None

    def inspect(self):
        index = self.current()
        if index is not None:
            entry = self.plan.entries[index]
            self.details.set(f"{entry.note}   ·   {entry.source.name}" +
                             (f"  →  {entry.output.name}" if entry.output else ""))
            self.video.configure(values=["Skip / choose video"] + [p.name for p in entry.choices])
            self.video.current(1 + entry.choices.index(entry.video) if entry.video else 0)
            self.lang.current(next((i for i, (_, code) in enumerate(self.languages, 1) if code == entry.language), 0))
        else:
            self.video.set("")
            self.lang.set("")
        self.buttons()

    def buttons(self):
        index = self.current()
        can_edit = index is not None and self.plan.entries[index].state not in ("Unmatched", "Created")
        for button, active in ((self.open, True), (self.deep, True), (self.rescan, self.location.get() != "No folder selected"),
                               (self.all, self.plan is not None), (self.none, bool(self.selected)),
                               (self.match, can_edit), (self.apply, bool(self.selected))):
            button.configure(state="normal" if active and not self.busy else "disabled")
        for field in (self.video, self.lang):
            field.configure(state="readonly" if can_edit else "disabled")
        self.view.configure(state="disabled" if self.busy else "readonly")
        self.apply.configure(text=f"Create SRT copies ({len(self.selected)})")

    def click(self, event):
        row = self.rows.identify_row(event.y)
        if row and self.rows.identify_column(event.x) == "#1":
            self.toggle(int(row))

    def toggle(self, index):
        if self.busy or index is None or self.plan.entries[index].state != "Ready":
            return
        self.selected.symmetric_difference_update({index})
        self.rows.set(str(index), "pick", "[x]" if index in self.selected else "[  ]")
        self.buttons()

    def select_all(self):
        for row in self.rows.get_children():
            if self.plan.entries[int(row)].state == "Ready":
                self.selected.add(int(row))
                self.rows.set(row, "pick", "[x]")
        self.buttons()

    def clear(self):
        self.selected.clear()
        self.refresh()

    def edit(self):
        index = self.current()
        if index is None:
            return
        entry = self.plan.entries[index]
        choice, language = self.video.current(), self.lang.current()
        entry.video = entry.choices[choice - 1] if choice > 0 else None
        entry.language = self.languages[language - 1][1] if language > 0 else None
        self.selected.discard(index)
        self.filter.set("All files")
        self.refresh()
        self.rows.selection_set(str(index))
        self.rows.see(str(index))

    def write(self):
        if not self.selected or self.busy:
            return
        chosen = [self.plan.entries[i] for i in sorted(self.selected)]
        if not messagebox.askokcancel("Create subtitle copies?",
            f"Create {len(chosen)} SRT files alongside the matched videos?\n\n"
            "Existing files are kept. ASS and WebVTT styling may be lost. This includes checked rows hidden by filters.",
            parent=self.root):
            return
        self.status.set("Saving the selected subtitles…")
        def export():
            errors = []
            for entry in chosen:
                try:
                    self.plan.write(entry)
                except Exception as error:
                    errors.append(f"{entry.source.name} — {error}")
            return len(chosen)-len(errors), errors
        self.background(export)


def main():
    root = tk.Tk()
    if sys.argv[1:] == ["--self-check"]:
        # Exercise the packaged UI, language data and conversion offline.
        from tempfile import TemporaryDirectory
        root.withdraw()
        app = Organizer(root)
        with TemporaryDirectory() as test:
            folder = Path(test)
            (folder / "Example.mkv").touch()
            (folder / "Example.slv.vtt").write_text(
                "WEBVTT\n\n00:00:00.500 --> 00:00:02.500\nŽivjo!\n", encoding="utf-8")
            app.plan = scan(folder)
            app.refresh()
            app.select_all()
            root.update_idletasks()
            assert app.selected == {0}
            target = app.plan.write(app.plan.entries[0])
            assert target.name == "Example.sl.srt" and "Živjo!" in target.read_text(encoding="utf-8")
        root.destroy()
    else:
        Organizer(root)
        root.mainloop()


if __name__ == "__main__":
    main()
