<p align="center">
  <img src="frontend/public/images/sublexarr.svg" width="88" alt="Sublexarr">
</p>
<h1 align="center">Sublexarr</h1>
<p align="center">Subtitle management for local folders, Sonarr, Radarr and Jellyfin.</p>

Sublexarr is an independently maintained fork of [Bazarr](https://github.com/morpheus65535/bazarr). It can translate English subtitles into Slovenian or another enabled language, convert existing text tracks to SRT, and read image-based subtitles locally.

**Development build.** Build from this repository for now. There is no published Sublexarr image or stable release yet. The local Compose setup starts with an isolated configuration and a read-only sample folder.

## Try it locally

With Docker Compose and Linux containers, run the following in a directory where you want to clone the project.

```sh
git clone https://github.com/Matjaz-P/Sublexarr.git
cd Sublexarr
mkdir subtitle-samples
docker compose -f compose.yaml -f compose.build.yaml -f compose.local.yaml up --build --wait
docker compose -f compose.yaml -f compose.build.yaml -f compose.local.yaml exec -T sublexarr cat /config/initial-password
```

Open [localhost:6768](http://127.0.0.1:6768/) and sign in as `admin` with that generated password. Change it in Settings. On Windows, `Docker-Test-Login.cmd` displays the initial password and opens the local app.

## Choose a library

| Start with | What you get |
| --- | --- |
| **[Folders](docs/FOLDERS.md)** | Save local and NAS libraries with profiles, local posters and scheduled scans. Open a movie or episode to search, upload, translate, convert, sync or export a subtitle. Scanning works without managers or provider keys. |
| **Settings → Library → Sonarr or Radarr** | Sync series with Sonarr or movies with Radarr. Either connection works independently. Use both for both libraries. These integrations supply metadata for the automated search and download workflows. |
| **[Sublexarr Desktop](desktop/README.md)** | Organize files, perform local OCR and optionally translate English subtitles to Slovenian on Windows. This has its own file access and translation settings. |

**First run** opens guided setup. Reopen it from **Settings → Overview**. Choose a folder, Sonarr, Radarr or both apps. For a managed library, enter the complete server URL, test it, choose languages in priority order and review a preset. Setup keeps existing assignments and can optionally assign the preset to titles without a profile.

**For one movie or episode**, choose **Manual search**. Expand the season first for a TV episode. **Subtitles** opens the preferred tool for that profile. Search providers in any supported language, upload a file or translate a subtitle you already have. Choosing a language here leaves your profile unchanged. Click **Inspect tracks** to see what the video contains, then **Scan Disk** to refresh the library. See [the subtitle workflow](docs/SUBTITLES.md) for automatic translation, hidden tracks and connection troubleshooting.

See the [settings guide](docs/SETTINGS.md) for the six categories, **Show Advanced** and connecting a translation service under **AI Integration**.

**Try Folders** by putting a video and a matching subtitle such as `Film.mkv` and `Film.sl.srt` in `subtitle-samples` for the quick start above. Open **Folders → Scan folder**, choose a language and select **Missing**, **Found** or **Review**. A scan is read-only. [Use a real collection with Compose](DOCKER.md#folder-only-setup) or set `SUBLEXARR_MEDIA_ROOT` to an absolute media directory before starting a native web server.

**Connect a service** by enabling it, checking its server address and selecting **Import from config.xml**. Choose that service’s configuration file on your computer. The browser reads it locally and fills only the masked API key. Verify the destination before clicking **Test**, then **Save**. You can paste a key instead. The XML file is never uploaded. The key is still required for sync and is sent to Sublexarr when testing or saving. A runtime override may differ from the value in the file.

For a quick test without a library, use the [standalone sample translator](AI-SUBTITLES.md#compare-short-samples).

## What the fork changes

| Feature | Behavior |
| --- | --- |
| Translation | Gemini is the initial provider. There are dedicated OpenAI and Claude settings and support for self-hosted OpenAI-compatible endpoints. |
| Quota handling | Completed Gemini batches can be resumed. Responses are checked against cue IDs before the translated file is published. Automatic fallback is opt-in. |
| Local OCR | Convert embedded PGS and VobSub tracks to SRT using PyAV and Tesseract. The container includes English and Slovenian language data. |
| Jellyfin | Create UTF-8 SRT sidecars while retaining the source. Playback compatibility still depends on the client and media codecs. |
| Small servers | One local OCR task at a time, reusable recognized tracks, and configurable Compose resource limits. |

## Documentation

- [Standalone Windows organizer, English-to-Slovenian Gemini translation and local OCR](desktop/README.md)
- [Docker Compose, storage and upgrades](DOCKER.md)
- [Translation, OCR, standalone tests and Windows setup](AI-SUBTITLES.md)
- [Development and release process](CONTRIBUTING.md)
- [Security policy and upstream fixes](SECURITY.md)
- [GitHub branch protection and recovery](docs/BRANCH-PROTECTION.md)
- [Subtitle provider compatibility and testing](docs/SUBTITLE-PROVIDERS.md)

Report issues with this fork in [Sublexarr issues](https://github.com/Matjaz-P/Sublexarr/issues). Use the private channel in the security policy for security reports.

## Origin and license

Based on Bazarr 1.6.3, upstream commit [5406d98](https://github.com/morpheus65535/bazarr/commit/5406d98d5efa630f7f491216133d81905a819431). Copyright 2010–2026 Bazarr contributors. Thanks to the Bazarr maintainers and contributors for the original application.

Modified by Matjaz-P and Sublexarr contributors on 2026-12-27. Changes include translation, OCR and subtitle conversion, provider settings, branding, update handling, security backports and deployment tooling. See [the change log](CHANGELOG.md) and Git history for details.

Distributed under the [GNU General Public License, version 3](LICENSE), without warranty. Bundled third-party packages retain their respective notices and licenses.
