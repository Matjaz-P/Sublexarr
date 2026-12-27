# Sublexarr UX review

**Local design branch · 27 December 2026 · Compared with main at 3196858**

**Desktop update.** This report describes the original organizer preview. The [current standalone build](../desktop/README.md) also supports scanning for missing Slovenian subtitles, Gemini translation and local OCR.

**Settings update.** This review records the earlier design. See the [current settings guide](SETTINGS.md) for the six categories, Show Advanced, section navigation and the AI Integration page.

## Recommendation

Keep the existing navigation, tables, theme, job queue and direct URLs. Change the starting point and put decisions in the order people make them. A new user should be able to connect a library, choose a language, and try one subtitle before thinking about automatic downloads.

The Windows folder organizer serves a different user. It opens a local folder, previews proposed files and waits for confirmation. It does not need library services, Docker or a provider account. Keep this workflow available separately even if it eventually shares more UI with the server.

This is a product walkthrough, code review and comparison with published documentation. No usability study with end users was conducted. The prioritization below is a hypothesis to test.

## What is there today

The main branch has seven settings groups with **20 destination pages**, plus the System area. Counting literal settings keys in the page components found 184 distinct keys excluding the provider catalog. Some are conditional, some are only read by other controls, and dynamic provider fields are extra. This is a measure of the maintenance surface, not the number of fields visible together.

| Existing group | Pages | Keep easy to reach | Move behind a local advanced section |
| --- | ---: | --- | --- |
| Library | 2 | Sonarr and Radarr host, API key, test and path validation | Tags, monitor rules, update behavior. Show path mappings when paths differ. |
| Integrations | 2 | Jellyfin and Plex connection and refresh | Webhook routing, special server and library overrides |
| Languages | 3 | Enabled languages and one default profile | Mappings, fallback for unidentified audio, single-language naming, profile groups |
| Providers | 5 | Download sources, translator, model, key, connection test and quota notice | Anti-captcha, metadata overrides, timeout, batch size and translation score |
| Subtitles | 3 | Save location, readable filename example, embedded tracks, SRT conversion | Scoring, release matching, upgrades, sync tuning, custom commands |
| Notifications | 1 | Opt-in notifications and a test action | Per-event routing and exclusions |
| Application | 4 | Authentication, appearance and job limits | Host binding, proxy, CORS, webhooks, schedules, maintenance and logs |

Keep authentication, active warnings, automatic spending, overwrite behavior and the effect of any destructive action visible. If an advanced value is enabled, show its effect in the collapsed summary. Preserve every deep link so existing documentation and bookmarks still work.

## What you can try now

| Task | Main | Local preview |
| --- | --- | --- |
| Open an unconnected instance | Lands on General, starting with host settings | Settings overview with direct Sonarr and Radarr setup and a summary of actual selections |
| Find an option | Navigate groups and tabs or search page titles with Ctrl+K | Search the 20 page destinations by terms such as Gemini, OCR, sync or proxy |
| Select translation preferences | Score slider first, then translator and a two-letter code | Translator and language name first. Scores, batch limits, timeout and credits stay available in Advanced translation. |
| Work on an external subtitle | 14 tools in one list with Translate last | Preview, Translate, Sync, Convert to SRT when applicable, More tools, and a separate Delete action |
| Choose a download | Seven columns including uploader and match details | Five default columns. Filter by language and standard, forced or hearing-impaired tracks. Reveal uploader and matches together. Failed downloads stay retryable. |
| Refresh metadata | Badge changes can recreate the router | The router stays mounted and badge data is updated separately |

The sample search uses five fictional provider results. It is included only in builds with `VITE_SUBLEXARR_SAMPLE=true`. No provider is contacted and the sample Download action writes nothing. The normal build excludes this route.

On the preview PC, use [Overview](http://localhost:6769/settings/overview) and [Try sample search](http://localhost:6769/sample-search). The original test app remains at [port 6768](http://127.0.0.1:6768/). The separate preview container has a temporary configuration and no library mounts. It loses its settings when stopped.

To rebuild the isolated preview from this branch in PowerShell, use Node from `frontend/.nvmrc` and Docker Desktop. Run these commands from the repository root with port 6769 free.

```powershell
docker compose -f compose.yaml -f compose.build.yaml build
Set-Location frontend
npm.cmd ci --ignore-scripts
$env:VITE_SUBLEXARR_SAMPLE = "true"
npm.cmd run build -- --outDir ../.docker-test/ux-build
Remove-Item Env:VITE_SUBLEXARR_SAMPLE
Set-Location ..
$web = (Resolve-Path .docker-test/ux-build).Path
docker run --detach --rm --name sublexarr-ux-preview --cpus=1 --memory=768m --pids-limit=160 --cap-drop=ALL --security-opt=no-new-privileges:true --mount "type=bind,source=$web,target=/app/frontend/build,readonly" --tmpfs /config:rw,mode=0700,uid=911,gid=911 --publish 127.0.0.1:6769:6767 sublexarr:local
docker exec sublexarr-ux-preview cat /config/initial-password
```

New instances generate a password for `admin`. After startup the password is available inside the container. Never enter production credentials into a design preview.

## Why these choices

- [Bazarr's setup guide](https://wiki.bazarr.media/Getting-Started/Setup-Guide/) distinguishes the available language list from the profiles that request downloads. Keep both concepts, but show an example of how they work together.
- [Sonarr settings](https://wiki.servarr.com/sonarr/settings) give users an advanced view. [Nielsen Norman Group's progressive disclosure guidance](https://www.nngroup.com/articles/progressive-disclosure/) supports keeping primary controls visible and making the next level easy to find. Start with one clearly named expansion per section. Avoid an app-wide mode that makes controls disappear unpredictably.
- [tinyMediaManager's preview](https://www.tinymediamanager.org/blog/movie-renamer-preview-donator-feature/) separates planning from writing. The organizer applies this to subtitle copies. It blocks conflicting destinations and leaves originals untouched.
- [Jellyfin's external file naming guidance](https://jellyfin.org/docs/general/server/media/movies/) supports language and flag suffixes. The organizer uses names such as `Film.sl.srt`, `Film.en.forced.srt` and `Film.en.sdh.srt`. It distinguishes Hindi from a hearing-impaired marker.
- [React lazy loading](https://react.dev/reference/react/lazy) supports deferring page imports. In this application the modal registry also had to work when a page loads after startup.

## Performance evidence

These measurements compare local production builds using the same Node environment. Bytes are sums of each file compressed independently with gzip level 9. They are estimates of transfer size with gzip, not network timings. The normal preview build excludes the fictional search screen.

| Measure | Main | Preview | Change |
| --- | ---: | ---: | ---: |
| Initial JavaScript, estimated gzip | 502,971 B | 423,196 B | −15.9% |
| Initial JS and CSS, estimated gzip | 551,969 B | 471,608 B | −14.6% |
| First unconnected page including its direct dependencies | 551,969 B | 474,718 B | −14.0% |
| All JS and CSS combined, estimated gzip | 597,795 B | 637,638 B | +6.7% |
| Initial JS and CSS file count | 15 | 19 | +4 |
| Service worker precache entries | 26 | 7 | −19 |

The cost shifts to first visits to less-used screens. Code for settings, details and system pages loads on demand. The service worker caches requested hashed JS and CSS rather than downloading every page when it installs. The server-rendered HTML and API responses stay outside that cache. Separate testing on a slower connection is still needed. Asset sizing alone cannot establish time to first interaction or lower server CPU.

The standalone scan of 500 synthetic media filenames and 1,000 subtitle filenames took 38.4–41.7 ms in five local runs. This measured name matching only, excluding UI painting, conversion and NAS latency. The scan does no video decoding. Folder export is sequential and opt-in.

## Validation

The full frontend suite passed 764 tests. Type checking, lint, stylesheet checks and both production builds passed. A browser walkthrough confirmed the initial setup route, a Gemini keyword search, Slovenian selection, expansion of advanced controls, filtering five fictional results to one forced track, and a simulated selection. Ten desktop tests and a packaged UI self-check exercised temporary folders and synthetic captions. Real library writes and cloud translation were outside this test.

## Next decisions before merging

1. **Validate the new flow.** Ask a new user to enable Slovenian, find Gemini settings, identify a forced track, and return to the movie without saving changes. Record errors, unnecessary clicks and missing controls. Repeat with keyboard navigation and a narrow screen.
2. **Make the library list more actionable.** Keep list view as the default. Show title, requested languages, available tracks, and one context-dependent action. Add filters for missing, ready to translate and needs review. Keep posters optional. Avoid preloading full subtitle text or running OCR when listing items.
3. **Make manual selection more transparent.** Keep match warnings visible even in the condensed view. Separate the matching score from translation quality. Offer an explanation before introducing a recommended result. Show the proposed output, cost estimate and collision warning before starting a paid translation.
4. **Reduce duplication.** After testing search use, decide whether to combine the overview filter with Ctrl+K. Consider moving server management to System while retaining redirect routes. Audit the inherited donation link so users know which project it supports.
5. **Benchmark representative libraries.** Compare first interaction, p95 search and list latency, memory and disk reads on the same library with cold and warm caches. Test the J6412 only when a server trial is authorized.
6. **Keep the desktop scope explicit.** The current [folder organizer](../desktop/README.md) handles local text files. Embedded extraction, OCR, AI translation, a signed installer and cross-platform packages remain separate work.
