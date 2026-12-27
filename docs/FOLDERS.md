# Manage subtitles without Sonarr or Radarr

Open **Folders** to inspect local videos or a mounted NAS share. Use [the Compose instructions](../DOCKER.md#folder-only-setup) to mount your media. For a native web server, set `SUBLEXARR_MEDIA_ROOT` to an absolute media directory before starting Sublexarr. All signed-in users share the same libraries and can access this mount. Keep personal files and credentials elsewhere.

## Start with one folder

1. Choose **Quick scan**. Leave **Subfolder** empty for the entire mount or enter a relative path such as `TV/Drama`.
2. Leave **Check embedded subtitles** on to inspect video headers, including audio languages used by profile rules. This needs PyAV. Scans read local metadata and contact no outside services.
3. Choose **Scan folder**. Select a language and use **Missing** to narrow the results. **Review** flags unreadable headers, ambiguous filenames and unknown languages when Sublexarr cannot confirm a match. **Found** means a matching file or track was detected. Scanning does not verify its dialogue or timing.
4. Choose **Add library** to keep these options. Give it a name, optionally select an existing subtitle profile, then choose **Save and scan**. **Edit library** lets you change the profile, schedule or path. Removing the library leaves videos and subtitles untouched.

To make a profile, enable languages under **Settings → Subtitles → Languages**, then open **Profiles**. A saved library uses the profile’s language requirements, track types, cutoffs and audio conditions. Enable embedded checks when using audio conditions. Rescan after changing the profile. The language selector can temporarily check one language without changing that profile. A forced-only track can satisfy an explicit forced request. It does not cover full dialogue.

## Open a movie or episode

Choose a poster or a title in the table. The details list separate files and embedded tracks with language, format and flags. **Wanted by profile** lists the outstanding requests. Select a tool for this video.

| Tool | What happens |
| --- | --- |
| Search | Choose a language and confirm Movie or Episode. **Search providers** contacts enabled [download sources](SUBTITLE-PROVIDERS.md). Depending on the source, this can share release information, IDs or a video hash. Review the release before downloading. |
| Upload | Choose a local SRT, WebVTT, ASS or SSA file up to 10 MiB. Check the language and flags. Use UTF-8 or UTF-16 with a byte order mark. |
| Translate | Select a track and target language. Confirm that subtitle text may go to the configured translation provider and incur charges. Set up the provider under **Settings → AI Integration**. |
| Convert / OCR | Extract an embedded text track or convert an existing file to SRT. Image tracks need OCR and matching Tesseract data. Choose the source language if the track has no label. Words permanently drawn on the picture cannot be extracted this way. |
| Sync | Align a copy with the video using FFmpeg and ffsubsync. Low-quality alignments are rejected. Successful output uses a separate `.synced.srt` filename. |

**Open translation first** in the profile sets the initial tool. Folder scans never start automatic searches, translations or downloads. If a translation is running, reopen the same video in the same browser tab to check progress. Avoid starting another scan while working on a title.

## Review and save

Check the filename, caption count and first caption in the preview. Outputs are UTF-8 SRT. Conversion can lose styling. **Export SRT** downloads a copy to your browser and works with a read-only mount. **Save beside video** creates a new file, for example `Film.sl.srt`. It requires write access and never replaces an existing destination. The source video and original subtitles stay intact. Linux mounts must support hard links for safe publication. Use browser export if your share does not support them.

Search choices are single-use and expire after ten minutes. Preview data lives in a bounded memory cache for up to 30 minutes. A restart, rescan or library edit can invalidate a pending save. Gemini keeps checkpoints for interrupted translations in the configuration cache so retries with the same video, text, model and languages can resume.

## Filenames, artwork and schedules

- Use names like `Film (2025).mkv`, `Film (2025).en.srt`, `Film (2025).sl.sdh.vtt` and `Show.S01E02.mkv`. A numbered episode inside `Show/Season 1` also works. Filenames determine the title and episode. IDs in names can help providers that require IMDb or TMDB matches. Check the release before saving.
- Add a local `poster.jpg`, `folder.jpg`, `Film-poster.jpg` or `Film.jpg` beside the video. A season can also use `season01-poster.jpg` or the series poster in its parent folder within the scan. JPEG and PNG up to 8 MiB are supported. Choose **Posters** or **Table** to change the view.
- Each scan handles up to 50,000 recognized files. Use separate subfolders for large collections. The server stores up to 12 saved definitions in `config/folder-libraries.json`. Inventories are kept in memory. After restarting, rescan manual libraries. For scheduled libraries the server checks every five minutes and starts one due scan at a time. Available intervals are 6 hours, 12 hours, daily and weekly. The default is manual.
