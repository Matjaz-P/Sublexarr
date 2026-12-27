# Sublexarr translation and OCR

[Docker Compose setup](DOCKER.md) · [Windows setup](#rebuild-on-windows)

## Compare short samples

1. From the project root, place up to three of your own UTF-8 English subtitle files ending in `.en.srt` under `subtitle-samples/english/`. The sampler reads the first three filenames alphabetically and takes 24 cues per file.
2. With Python 3.11, run `python try_subtitles.py --prepare`. This creates local clips and a private `.env.gemini` template without making an API request. It uses the project’s bundled libraries.
3. Set `GEMINI_API_KEY` in `.env.gemini`. Run `python try_subtitles.py`, then open `subtitle-samples/Review.html`. On Windows you can also use `Test-Subtitles.cmd` after setting up the virtual environment.
4. Each missing translation costs one Gemini request. Successful files under `subtitle-samples/clips/` are skipped on subsequent runs. Move an old `.sl.srt` aside to repeat a translation. Optional reference translations in `subtitle-samples/reference/` need matching filenames and timestamps.

The sampler is independent of the web app. Never commit your subtitles, translations or API keys. The sampler does not read the app’s settings, and Docker does not load the sampler’s key.

## First library translation

1. Open **Settings → AI Integration** in [Docker](http://127.0.0.1:6768/settings/ai/provider) or [the native installation](http://127.0.0.1:6767/settings/ai/provider).
2. Select **Google Gemini**. Paste a [Google AI Studio key](https://aistudio.google.com/apikey) into **Gemini API key** and click **Test Connection**. This sends one short English phrase for translation into Slovenian. Save the settings after the test.
3. Connect Sonarr for series or Radarr for movies. Sublexarr needs read access to the video and permission to write subtitles in its configured location. Configure path mappings if the services see different paths for the same files.
4. Open an English subtitle's menu on a movie or episode. Choose **Translate…**, confirm **Slovenian**, and start. Check the jobs queue for progress. A movie named `Film.mkv` normally gets a separate `Film.sl.srt`. The English track stays available. A successful translation can replace an existing target-language file of the same name.
5. For another target, enable it in **Settings → Subtitles → Languages** and choose it in the dialog. To set the default, choose the language under **Settings → AI Integration → Translate to**.

The initial Gemini model is `gemini-3.1-flash-lite`. Model availability and [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) depend on your project. Check [pricing](https://ai.google.dev/gemini-api/docs/pricing) before enabling automated work. The app does not enforce a spending limit.

## Requests and privacy

- The Gemini batch size counts subtitle cues. At 300 cues per request, a 1,200-cue film needs four requests if every batch succeeds. Retrying malformed replies can use extra requests. Lower the batch size if responses are truncated.
- On interruption, run the same translation again to resume. Completed batches are stored under `data/cache/translations/` until success. A changed source, destination, model or language pair starts a fresh translation. Abandoned checkpoints contain translated dialogue and can be removed when no jobs are running.
- Cloud translation sends subtitle text to the selected provider. Gemini may also receive the title, year, IMDb identifier and overview from the library. Video and audio stay local. Keep the Sublexarr data folder and web interface private because the settings include API credentials.
- **OpenAI** and **Anthropic Claude** each have their own key and model ID. Enter a model available to your account. Claude uses [Anthropic's Chat Completions compatibility endpoint](https://platform.claude.com/docs/en/api/openai-sdk). The separate **OpenAI-compatible API** option is for a configurable endpoint such as a local model server.
- Automatic fallback starts disabled. To use it, assign a language profile that requests Slovenian, turn on **Translate automatically when a subtitle is missing** and keep the source set to `en`. If a search misses the target, Sublexarr checks for a usable English sidecar, tries providers, then checks embedded tracks. The profile controls the requested languages. Its optional **Translate local subtitles before searching providers** setting also requires automatic fallback. See [profile preferences and quota use](docs/SUBTITLES.md#choose-how-translation-works).

## Convert subtitles for Jellyfin

Use **Convert to SRT** to create a UTF-8 text file without calling a translator. It keeps the original and refuses to overwrite an existing SRT. External ASS, SSA and WebVTT subtitles retain their timing but lose advanced styling and positioning. For embedded text tracks Sublexarr uses FFmpeg. **Extract** still preserves the original format where supported.

Embedded PGS and VobSub tracks need optical character recognition. Enable embedded subtitle detection and leave the relevant **Ignore Embedded** options off. Rescan the video if the track is missing. **Translate…** can also run OCR first in the same job. OCR uses the source language, so English-to-Slovenian translation requires English OCR data. Inspect the result for spelling errors, missing lines and timing, especially with stylized fonts. If the final bitmap has no end time or clear event, the last cue is displayed for four seconds.

Enable the Jellyfin library refresh options in Sublexarr or rescan the item in Jellyfin, then select the external SRT. This can prevent subtitle burn-in. [Client and codec support](https://jellyfin.org/docs/general/clients/codec-support/) still affects direct play.

## Running alongside Jellyfin on a small CPU

The [Intel J6412](https://www.intel.com/content/www/us/en/products/sku/214758/intel-celeron-processor-j6412-1-5m-cache-up-to-2-60-ghz/specifications.html) has four cores. The default on a four-core machine is two Sublexarr jobs. If playback competes for disk bandwidth, open **Settings → System → Access & security**, enable **Show Advanced** and reduce **Concurrent Jobs** to one. Existing installations retain their saved settings.

- Gemini runs remotely. Sublexarr parses SRT once and converts other text formats in memory.
- One local OCR job runs at a time. Tesseract defaults to one OpenMP thread unless you set `OMP_THREAD_LIMIT`. The app uses the fast language data installed below. The first run may read the entire container, even though only the chosen subtitle stream is decoded for OCR.
- When translating the same embedded bitmap track again, Sublexarr reuses the recognized SRT if the video, track, language, local language data and SRT still match. The check uses file sizes and modification times. Tiny metadata files in `data/cache/ocr/` are limited to 4,096 slots. Editing the SRT or replacing the movie can invalidate reuse. If a collision prevents extraction, select the existing SRT directly or move it aside.

To measure the OCR step, use the absolute stream index reported by ffprobe. The benchmark writes its SRT in a temporary directory, does not contact a translation service and does not change library records. Repeat without `--reuse` to measure a fresh OCR pass each time.

```powershell
.\venv\Scripts\python.exe dev-setup/benchmark_ocr.py "D:\Movies\Film.mkv" 3 --language eng --runs 5 --reuse
```

## Rebuild on Windows

Use Python 3.11 and the Node version from `frontend/.nvmrc`. From the project root in PowerShell, run the following for a new checkout.

```powershell
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt "setuptools<81"
npm.cmd ci --prefix frontend --ignore-scripts
npm.cmd run build --prefix frontend
```

For optional bitmap OCR, install PyAV, Tesseract bindings and the desired [language files](https://github.com/tesseract-ocr/tessdata_fast).

```powershell
.\venv\Scripts\python.exe -m pip install -r ocr-requirements.txt
New-Item -ItemType Directory -Force data/tessdata
foreach ($code in 'eng','slv') {
    Invoke-WebRequest "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/$code.traineddata" -OutFile "data/tessdata/$code.traineddata"
}
```

Run `Start-Bazarr.cmd` after building. The launcher uses port 6767. Configure authentication and restrict the listening address before entering any credentials.
