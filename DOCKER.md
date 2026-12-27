# Sublexarr with Docker Compose

## Local evaluation

Use the [README quick start](README.md#try-it-locally) to build `sublexarr:local`. The three Compose files together form a test project that listens on `127.0.0.1:6768`. It uses a dedicated network, a persistent volume for configuration, and the local `subtitle-samples` directory mounted read-only. You can try [standalone translation](AI-SUBTITLES.md#compare-short-samples) without connecting media services.

To stop the test service while keeping its configuration, run the following from the project directory.

```sh
docker compose -f compose.yaml -f compose.build.yaml -f compose.local.yaml down
```

## Folder-only setup

Mount the NAS share on the Docker host first. Set `MEDIA_DIR` in the project’s `.env` to that directory, for example `MEDIA_DIR=/mnt/nas/Media`. Leave `MEDIA_READ_ONLY=true`. The folder override creates a Compose network so you can run without Sonarr, Radarr or an existing media network.

```sh
docker compose -f compose.yaml -f compose.build.yaml -f compose.folders.yaml up --build -d --wait
docker compose -f compose.yaml -f compose.build.yaml -f compose.folders.yaml exec -T sublexarr cat /config/initial-password
```

Open [localhost:6768](http://127.0.0.1:6768/), sign in as `admin` and change the initial password. The folder override shares the regular server configuration volume. Use the existing login on an upgrade. If you already use the regular Compose stack, simply open **Folders** there. Changing your networking is unnecessary.

1. Choose **Folders**. Leave **Subfolder** empty for the entire mount or enter a relative directory such as `Movies` or `TV/Drama`. The server sees the mount as `/shared/media`. You can disable recursion or embedded track inspection before starting a scan.
2. Select **Scan folder**. Choose a language, then **Missing**, **Found** or **Review**. Switch between **Posters** and **Table**. Select **Add library** to keep the folder, a profile and a rescan schedule across restarts.
3. Open a title to see the tracks. Search providers, upload a subtitle, translate an existing track, convert to SRT or sync a copy. Review the preview and choose **Export SRT** to download the output with the default read-only mount.
4. To save new files beside videos, explicitly set `MEDIA_READ_ONLY=false` and recreate the container. Grant the service account write permission only in the intended media directories. The Linux filesystem must support hard links. The folder workflow refuses to replace an existing file. See [the full folder guide](docs/FOLDERS.md) for permissions, schedules and preview limits.

Use matching names such as `Film.mkv`, `Film.en.srt` and `Film.sl.sdh.srt`. Supported external formats are SRT, ASS, SSA, WebVTT and SUP. The scanner skips hidden entries, links and common sample, extra and download directories. It checks filenames and track tags, so review uncertain results. A poster can be named `Film-poster.jpg`, `Film.jpg`, `poster.jpg` or `folder.jpg` next to the video. PNG and JPEG are supported up to 8 MiB. Without local artwork the initial view is a table. You can switch between both views.

Only expose a dedicated media directory that all Sublexarr users may inspect. Keep private files and service configuration outside this mount. On a native server, set `SUBLEXARR_MEDIA_ROOT` before launch and install the PyAV dependency from `ocr-requirements.txt` for embedded inspection.

## Building for a Linux media server

The Dockerfile builds the web interface in a Node stage and runs the Python application as UID and GID 911, with supplementary group 1000 in Compose. FFmpeg, ffprobe, MediaInfo, OCR bindings and English and Slovenian OCR data are included. No GPU device is requested.

Build on an x86-64 workstation and transfer the image if your server has limited CPU or RAM.

```sh
docker compose -f compose.yaml -f compose.build.yaml build
docker image save --output sublexarr-amd64.tar sublexarr:local
```

Transfer the archive, `compose.yaml` and `.env.example` to a new directory on the host. Leave all test settings, API keys, subtitle samples and local volumes on the workstation. If distributing images to others, make the matching source and applicable license notices available with them.

## Configure the server

Copy `.env.example` to `.env` and review these settings first.

| Variable | Default | Purpose |
| --- | --- | --- |
| `MEDIA_NETWORK` | `media` | Existing Docker network shared with Sonarr, Radarr and Jellyfin |
| `MEDIA_DIR` | `/shared/media` | Existing host directory mounted at `/shared/media` inside Sublexarr |
| `MEDIA_READ_ONLY` | `true` | Protects the library while evaluating discovery |
| `SUBLEXARR_BIND` | `127.0.0.1` | Host address for the UI |
| `SUBLEXARR_PORT` | `6768` | Host port, independent of the internal port 6767 |
| `SUBLEXARR_CPUS` | `1.0` | CPU time available to this service |
| `SUBLEXARR_MEMORY` | `768m` | Container memory limit |
| `TZ` | `Etc/UTC` | Time zone for scheduled jobs |

The server project uses its own configuration volume. Do not mount an active Bazarr database in two containers. The web UI generates a new password at first startup.

```sh
docker image load -i sublexarr-amd64.tar
docker compose config --quiet
docker compose up -d --wait --wait-timeout 150
docker compose exec -T sublexarr cat /config/initial-password
```

Sign in as `admin`. Change the generated password before connecting any services. The initial-password file is only for first use. For remote access with the default binding, forward a port over SSH from your workstation, replacing `media-host` with the server name.

```sh
ssh -N -L 127.0.0.1:16768:127.0.0.1:6768 media-host
```

Open [localhost:16768](http://127.0.0.1:16768/). In Settings, replace the example service names `sonarr:8989`, `radarr:7878` and `http://jellyfin:8096` with your Docker service names and configure the services you want. For Sonarr and Radarr, use **Import from config.xml** if you have the file on the browser computer. In Docker it is usually in that service’s own configuration volume under `/config/config.xml`. Keep that volume private. You can also paste the key. Verify each connection. If the library paths differ between containers, configure path mappings.

A read-only library supports discovery. To save sidecars, first choose which application manages each library. Set `MEDIA_READ_ONLY=false` and run `docker compose up -d --wait` only after confirming file ownership and permissions. Avoid simultaneous writers. Review usage with `docker compose stats` during the initial scan.

## Updates

Sublexarr checks its own release notes. The Bazarr self-updater is disabled. To update a source build, back up the configuration, rebuild from the chosen revision, load the replacement image and run `docker compose up -d --force-recreate --wait`. Retain the previous image and matching configuration backup for rollback. To stop the service while retaining the named volume, use `docker compose down`.
