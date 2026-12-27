# Sublexarr Folder Organizer

The Windows preview creates **new SRT copies** alongside existing videos. It works offline and needs no account, API key, server or media manager. No task runs after closing it.

## Try it

1. Open `Sublexarr-Organizer.exe` and choose a small test folder. Turn off **Include subfolders** if you only want the current directory.
2. Check the original and proposed paths. **Ready** means the video name and a language suffix match. **Review** means you need to choose a video or language and click **Update match**. **Unmatched** means no video was found in the same folder or the parent of a `Subs` or `Subtitles` folder.
3. **Existing** keeps the current SRT in place. For a **Conflict**, select a row, choose a different match or **Skip / choose video**, and click **Update match**. The app checks destination names again.
4. Click the Save box or press Space on a ready row. **Select ready** checks all ready rows in the current view. **Clear** deselects everything, including hidden rows.
5. Click **Create SRT copies** and confirm the count. The app reports failures separately. Rescan to refresh the folder view.

For example, `First Film.mkv` and `Subs/First.Film.eng.forced.vtt` propose `First Film.en.forced.srt` alongside the movie. A subtitle called `English.srt` requires a manual match even if there is only one movie.

## Boundaries

- The scan reads names and file metadata. Export reads the chosen text subtitles. No video playback, OCR, embedded track extraction, provider search or AI translation is included in this preview.
- Accepted subtitle inputs are UTF-8 SRT, WebVTT, ASS and SSA up to 10 MiB per file. SRT input is copied, preserving its original bytes. Other text inputs are converted to UTF-8 SRT. Styling and positioning may be lost.
- Ambiguous names, two conflicting versions, missing language tags and regional variants may require review. The language chooser uses two-letter codes. Folder and file links are skipped. The app keeps the source and never replaces an existing destination. Keeping both tracks can make both appear in a media player.
- The check before writing compares metadata. Do not edit the library concurrently with export. Network-share permissions and filesystem behavior should be verified on a small sample first.

## Build and test

Use Python 3.11 on Windows with Tk support. From the project root in a clean virtual environment, run the following.

```powershell
python -m pip install "pyinstaller>=6.16,<7" "pysubs2==1.8.1"
python -m unittest desktop.test_organizer
python -m desktop.window --self-check
.\desktop\build.ps1
```

The build produces `deploy-output/desktop/Sublexarr-Organizer.exe` and runs an offline self-check with temporary files. The app is an unsigned local prototype. The source remains under the project's GPLv3 license. It uses pysubs2 and the language table bundled with Babelfish.
