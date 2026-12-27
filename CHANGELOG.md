# Sublexarr change log

## Unreleased · 0.2.0-dev.1 · Library and subtitle management

- Saved folder libraries now support subtitle profiles, rescan schedules, local season artwork and movie or episode identification without a manager.
- Added per-video provider search, upload, translation, conversion, OCR and synchronization to Folders. Review an SRT preview, export it or create a new file beside the video. Existing destinations are protected.
- Added manual search, profile requests, track visibility controls and indexed-file warnings for managed titles. Track inspection explains language detection and ignored streams.
- Added checkpoint recovery across temporary staging directories for folder translations with Gemini.

## 0.1.0-dev.1 · 2026-12-27

- Added the Windows folder organizer with shared library scanning, manual matching, local OCR and resumable English-to-Slovenian Gemini translation. The desktop tool and web server share the Gemini and OCR code.
- Added searchable settings, a guided library overview, language and track-type filters, and on-demand page loading. The synthetic search demo is enabled only in explicit preview builds.

- Established Sublexarr as an independently versioned GPLv3 fork of Bazarr 1.6.3. Preserved upstream history and disabled self-installation of upstream updates, online announcements and analytics reporting.
- Added dedicated OpenAI and Claude options, an English-to-Slovenian test, and resumable Gemini translation with validated cue IDs and staged output.
- Added local SRT conversion and optional bitmap OCR with bounded concurrency, output reuse and cancellation.
- Prefer indexed external subtitles for translation fallback. Adapted [Bazarr's upgrade safeguard](https://github.com/morpheus65535/bazarr/commit/17f576dd49fd6ee8891e9de3860ccf6526b77d74) to keep fallback translations out of upgrade jobs and protect existing target files.
- Backported the [documented upstream security fixes](SECURITY.md).
- Added an isolated Docker Compose test profile, a standalone sample comparison, CI checks and a release-triggered GHCR workflow.
