# Sublexarr Desktop

Open **Sublexarr-Organizer.exe** on Windows. The standalone build includes its own Python runtime, subtitle decoder, Tesseract OCR and the English and Slovenian language data. No Docker, Sonarr, Radarr, cloud account or service is required for scanning, organization or OCR. Gemini translation requires a Google AI Studio key and internet access.

## Find missing Slovenian subtitles

1. On **Find Slovenian subtitles**, choose a local folder or paste a Windows network path and click **Scan folder**. Leave **Include subfolders** and **Check embedded subtitles** on for a media library. If embedded inspection is disabled, only external files count.
2. **Missing Slovenian** shows the videos that still need attention. Search by title and review the source column. The scan never sends dialogue to Google. A scan reads filenames and may inspect video headers. It skips common download, torrent, trailer, sample and extra directories as well as file links.
3. Check one row for your first test. **Select ready** checks all visible translatable rows. Changing a filter keeps earlier selections. Use **Clear** to start over.
4. Type a [Gemini API key](https://aistudio.google.com/apikey) and confirm the model and maximum requests for this run. Typed keys are held only in memory. The app also accepts the `GEMINI_API_KEY` and `GEMINI_MODEL` environment variables or a private `.env.gemini` file next to the executable. The source checkout reads this file from the project root. Keep any plaintext key file private.
5. Click **Translate selected** and review the confirmation. The app processes one title at a time, saves new UTF-8 SRT files alongside the videos and never replaces an existing destination. For a video named `Film.mkv`, standard output is `Film.sl.srt`. English hearing-impaired captions produce `Film.sl.sdh.srt`. Refresh the library in your player if needed.

| Status | Meaning |
| --- | --- |
| Translate | English text found in an external SRT, WebVTT, ASS or SSA file, or in a supported embedded subtitle stream. |
| OCR + translate | English bitmap source. Tesseract reads the captions locally before Gemini translates the text. |
| Slovenian | A full Slovenian subtitle is already present, external or embedded. Use **All videos** to see it. |
| No English | No usable full English subtitle. Untagged tracks, commentary and forced-only subtitles are not automatically used as full dialogue. |
| Review | Conflicting video names, an existing blocked destination or unreadable media. Inspect the file before trying again. |

**Save source SRT without Gemini** exports the highlighted embedded track or bitmap subtitle in its own language. It can turn an existing Slovenian PGS track into text without using Gemini. Exporting an English source makes the new SRT available for translation immediately.

### Fix an unmatched English file

The two tabs share one folder and inventory. Highlight a video and choose **Match subtitle file…**. The organizer focuses on that video and unmatched files in its folder. Choose the correct file, verify the video, pick English and click **Update match**. Check the row and confirm **Create SRT copies**. Use **Back to translations** to refresh the missing list. Only saved files affect automatic matching. Click **Show all videos** to leave the focused view.

### Quota and privacy

The initial limit is **10 requests per run**, with up to 200 cues or 14,000 dialogue characters per batch. A long video may require several requests. A quota or connection error stops the queue. Failed attempts count against the run limit. Project limits and charges depend on your Google account and model. See [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) and [pricing](https://ai.google.dev/gemini-api/docs/pricing).

Only English dialogue, cue identifiers and translation instructions go to Google. Media, OCR images, paths and timestamps stay on the PC or your share. Press **Stop** to cancel at a safe point. A request already in flight can finish before cancellation. Select the same video and model again to reuse completed batches and locally extracted text. No partial translation is published.

The desktop cache is in `%LOCALAPPDATA%\Sublexarr\Desktop`. The header database is reused when file size and modification time match. The `progress` folder holds English dialogue and translated text until a successful save. Remove abandoned progress files with the app closed if needed. Doing so loses that progress. Changes to source, track or model start a new job.

Matching relies on filenames and language metadata. A mislabeled or partial track can be misclassified. Check the first few results, especially OCR output, and do not have another application manage the same files at the same time. PGS, DVD and DVB bitmap streams and external language-tagged PGS `.sup` files are supported. OCR can read a whole container. The app does not download new subtitles or transcribe audio.

Use the optional command-line argument `--folder "D:\Media"` to start a read-only scan on launch. A shortcut cannot select titles or start a translation.

## Organize files

1. Open `Sublexarr-Organizer.exe` and choose a small test folder. Turn off **Include subfolders** if you only want the current directory.
2. Check the original and proposed paths. **Ready** means the video name and a language suffix match. **Review** means you need to choose a video or language and click **Update match**. **Unmatched** means no video was found in the same folder or the parent of a `Subs` or `Subtitles` folder.
3. **Existing** keeps the current SRT in place. For a **Conflict**, select a row, choose a different match or **Skip / choose video**, and click **Update match**. The app checks destination names again.
4. Click the Save box or press Space on a ready row. **Select ready** checks all ready rows in the current view. **Clear** deselects everything, including hidden rows.
5. Click **Create SRT copies** and confirm the count. The app reports failures separately. Rescan to refresh the folder view.

For example, `First Film.mkv` and `Subs/First.Film.eng.forced.vtt` propose `First Film.en.forced.srt` alongside the movie. A subtitle called `English.srt` requires a manual match even if there is only one movie.

The organizer supports UTF-8 SRT, WebVTT, ASS and SSA inputs up to 10 MiB. SRT files are copied byte for byte. Other text inputs are converted to UTF-8 SRT, which may lose styling and positioning. Ambiguous names, duplicate versions and missing language tags need review. The language chooser uses two-letter codes. Folder and file links are skipped. Keeping both tracks can make both appear in a media player.

## Build and test

Use Python 3.11 on Windows with Tk support. From the project root, activate an isolated virtual environment and run the following.

```powershell
python -m pip install -r desktop/requirements.txt
.\desktop\get-ocr-data.ps1
python -m unittest desktop.test_organizer desktop.test_translation
python -m desktop.window --self-check
.\desktop\build.ps1
```

The build produces `deploy-output/desktop/Sublexarr-Organizer.exe`. The self-check uses a temporary folder, synthetic captions, real local English OCR and a simulated Gemini response. It loads the Slovenian OCR model and verifies output timing. It does not use a real API key. The app is an unsigned local development build under GPLv3. Review bundled dependency notices before any redistribution.
