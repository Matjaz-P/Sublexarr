# Subtitle provider audit

**Scope** — Sublexarr development build based on `e4f63a1`, including the provider fixes in this change. The checks cover registration, configuration, selected searches, rate limits and fixture downloads. **Live service health remains unverified.** Anonymous metadata requests to OpenSubtitles.com, SubDL, SubSource and Subtis stopped at the cloud proxy with a CONNECT 403 before contacting the providers. No live credentials, media, downloads or paid calls were used.

## Choosing a source

In **Settings → Providers → Download sources**, add a source appropriate to your language and account. Use **System tools → Providers** to check retry times. A “Good” status means the app has no recorded throttle for that provider. It does not confirm a successful search. The [status endpoint](../bazarr/api/providers/providers.py) reads local state. The independent **Folders** scanner checks existing files and embedded tracks locally. It does not search online.

The [settings catalog](../frontend/src/pages/Settings/Providers/list.tsx) has **63 entries**. **62** are available for new selections. BSPlayer always returns an empty list and is retained for existing installations to disable. The [runtime registry](../custom_libs/subliminal_patch/providers/__init__.py) loads **64 adapters**, including the backend-only Shooter adapter. All catalog keys resolve to adapters. The list includes private sites, local extraction, self-hosted archives and speech recognition.

### Folder searches

**Folders** can search enabled download providers directly. Filename metadata, optional local ID tags and configured hashes supply the match information. Coverage varies when manager IDs are absent. Folder searches skip embedded extraction, Whisper, BSPlayer and paid SubDL translation candidates. Use **Translate** for an explicit translation request. The folder tests use simulated provider responses, including an OpenSubtitles.com search and download.

### Slovenian

**16** selectable adapters declare plain Slovenian (`slv`) and English (`eng`) support. This is a language filter declaration. Actual coverage depends on the title, release and service. Check the original uploader and language metadata when human translation matters.

| Sources | Setup and scope |
| --- | --- |
| OpenSubtitles.com, Titlovi | Each requires an account. Test one movie and one episode in Slovenian and English. OpenSubtitles also needs an application key. |
| SubDL, SubSource | Each requires its own API key. Keep SubDL AI translation off for ordinary search tests. |
| Addic7ed, Subvault | Addic7ed requires credentials or cookies and may require a challenge. Subvault is a separate third-party proxy for episodes. |
| Subtitle Cat, YIFY Subtitles | No login fields in Sublexarr. Check machine translation settings on Subtitle Cat. YIFY is movie-only. |
| TsukiHime | Anime. Requires AniDB metadata to match releases. |
| AvistaZ, CinemaZ, HDBits | Private access. These do not serve as anonymous test sources. |
| Subsarr, SubsDump | Require a separately hosted archive. Coverage depends on its contents. |
| Embedded Subtitles, Whisper | Extraction from your media and transcription through a configured server, respectively. Neither supplies public subtitle files. |

Prijevodi Online currently declares Croatian, Montenegrin, Serbian, Bosnian and Serbo-Croatian. It does not advertise Slovenian. Its optional paid translations can spend account tokens.

## Findings and release checks

- **Fixed in this change** — Titlovi dropped explicitly requested Serbian Latin results because it returned the generic Serbian code. Tests now exercise Serbian scripts, Slovenian, episode packs and mixed archives. The modal excludes retired BSPlayer from new selections and lets existing users remove it.
- **Fixed in this change** — OpenSubtitles.com now uses the successful response after a session refresh, restores VIP authorization from cache and surfaces connection failures. The provider accepts only its standard and VIP API hosts, rejects API redirects, omits API credentials on signed file requests, and limits debug logging of HTTP responses to status codes. Tests use synthetic sessions and data.
- **Before public distribution** — Confirm permission and rate limits for the inherited OpenSubtitles application key wired into [provider configuration](../bazarr/app/get_providers.py). Arrange a project-specific key or a supported user configuration if required. Never paste application secrets into issues or CI logs.
- **Before recommending legacy sources** — Review plain HTTP endpoints, especially [Napisy24](../custom_libs/subliminal_patch/providers/napisy24.py) and [XSubs](../custom_libs/subliminal_patch/providers/xsubs.py). Avoid sending personal credentials over plaintext. Confirm supported secure endpoints with each service. Also check provider terms, quotas and redistribution rights.
- **Live acceptance** — On a disposable manager-connected library, enable one source at a time with an authorized account if needed. Use a rights-cleared title and separate movie and episode examples. Record the date, adapter, language, release match, result count and response class. Verify one permitted download, the extracted language, season and episode, and playback. Compare a known absent title. Stop on rate limits or access challenges. Keep paid features off. Redact URLs with tokens, account details, paths and dialogue.

## Inventory

The table uses stable configuration keys. Media and language columns reflect the loaded adapter classes. “Both” means movies and episodes. The final column shows the type of check in this audit. **Fixture** means provider-specific offline tests ran using mocks or local data. **Registry** means only configuration and registration were checked here. Neither confirms availability.

| Key | Media | EN | SL | Access or special setup | Check |
| --- | --- | --- | --- | --- | --- |
| `addic7ed` | Both | Yes | Yes | Account or cookies | Registry |
| `altyazidb` | Both | Yes | — | API key | Fixture |
| `animekalesi` | Episodes | — | — | No credential field | Registry |
| `animesubinfo` | Both | — | — | No credential field | Registry |
| `animetosho` | Episodes | Yes | — | AniDB | Registry |
| `animetosho_net` | Episodes | Yes | — | AniDB | Registry |
| `assrt` | Both | Yes | — | Token | Registry |
| `avistaz` | Both | Yes | Yes | Private cookies | Registry |
| `bayflix` | Both | — | — | No credential field | Registry |
| `betaseries` | Episodes | Yes | — | Token | Registry |
| `bsplayer` | Both | Yes | — | Retired | Registry |
| `cinemaz` | Both | Yes | Yes | Private cookies | Registry |
| `embeddedsubtitles` | Both | Yes | Yes | Local extraction | Registry |
| `greeksubs` | Both | — | — | No credential field | Registry |
| `greeksubtitles` | Both | Yes | — | HTTP | Registry |
| `hdbits` | Both | Yes | Yes | Private passkey | Registry |
| `hosszupuska` | Episodes | Yes | — | HTTP | Registry |
| `jimaku` | Both | — | — | API key and AniDB | Registry |
| `karagarga` | Movies | Yes | — | Private account | Registry |
| `ktuvit` | Both | — | — | Email and password hash | Registry |
| `legendasdivx` | Both | — | — | Account | Registry |
| `legendasnet` | Both | — | — | Account | Registry |
| `napiprojekt` | Both | — | — | File hash options | Registry |
| `napisy24` | Both | — | — | API account optional, HTTP | Registry |
| `nekur` | Movies | — | — | HTTP | Registry |
| `opensubtitlescom` | Both | Yes | Yes | Account and application key | Fixture |
| `pipocas` | Both | Yes | — | Account | Registry |
| `prijevodionline` | Both | — | — | API key, optional paid results | Fixture |
| `regielive` | Both | — | — | No credential field | Registry |
| `shooter` | Both | — | — | Backend only | Registry |
| `soustitreseu` | Both | Yes | — | No credential field | Registry |
| `subclub` | Both | — | — | No credential field | Registry |
| `subdl` | Both | Yes | Yes | API key, optional paid AI | Fixture |
| `subf2m` | Both | Yes | — | User agent | Registry |
| `subhd` | Both | Yes | — | Site URL | Fixture |
| `subsarr` | Both | Yes | Yes | Self-hosted archive | Registry |
| `subscenter` | Both | — | — | HTTP | Registry |
| `subsdump` | Both | Yes | Yes | Self-hosted, optional key | Fixture |
| `subsource` | Both | Yes | Yes | API key | Fixture |
| `subsro` | Both | Yes | — | API key | Registry |
| `subssabbz` | Both | Yes | — | No credential field | Registry |
| `subsunacs` | Both | Yes | — | No credential field | Registry |
| `subsynchro` | Movies | — | — | No credential field | Registry |
| `subtis` | Movies | — | — | No credential field | Registry |
| `subtitlecat` | Both | Yes | Yes | Machine translation filter | Registry |
| `subtitrarinoi` | Both | — | — | No credential field | Registry |
| `subtitriid` | Movies | — | — | No credential field | Registry |
| `subtitulamostv` | Episodes | Yes | — | No credential field | Registry |
| `subvault` | Episodes | Yes | Yes | Third-party proxy | Registry |
| `subx` | Both | — | — | API key | Registry |
| `supersubtitles` | Both | Yes | — | No credential field | Registry |
| `titlovi` | Both | Yes | Yes | Account | Fixture |
| `titrari` | Both | Yes | — | No credential field | Registry |
| `titulky` | Both | — | — | VIP account | Registry |
| `tsukihime` | Both | Yes | Yes | AniDB | Fixture |
| `turkcealtyaziorg` | Both | Yes | — | Optional cookies | Registry |
| `tvsubtitles` | Episodes | Yes | — | No credential field | Registry |
| `vladoonmooo` | Both | — | — | No credential field | Registry |
| `whisperai` | Both | Yes | Yes | Transcription endpoint | Registry |
| `wizdom` | Both | — | — | No credential field | Registry |
| `xsubs` | Episodes | — | — | Account, HTTP | Registry |
| `yavkanet` | Both | Yes | — | No credential field | Registry |
| `yifysubtitles` | Movies | Yes | Yes | No credential field | Registry |
| `zimuku` | Both | Yes | — | No credential field | Fixture |

## Repeat the offline checks

Use the repository’s CI Python dependencies and Bash from the repository root. The two deselections prevent the optional SubDL integration tests from using an account.

```bash
python -m pytest -q \
  tests/bazarr/test_{app_get_providers,get_providers_blacklist,provider_api_paths,renamed_providers,provider_catalog}.py \
  tests/subliminal_patch/test_{altyazidb,opensubtitlescom,prijevodi,subdl,subsource,subsdump,subhd,titlovi,tsukihime,zimuku}.py \
  --deselect=tests/subliminal_patch/test_subdl.py::test_list_subtitles_movie \
  --deselect=tests/subliminal_patch/test_subdl.py::test_download_subtitle

cd frontend
node node_modules/vitest/vitest.mjs run src/pages/Settings/Providers/{Subtitles,Metadata}.test.tsx
```

[Catalog tests](../tests/bazarr/test_provider_catalog.py) compare UI keys to actual registrations and bind configured parameter names to each constructor without logging in. When adding a provider, update the matrix and include a synthetic search success, a no-result response, authentication or quota failures where relevant, and a safe test of subtitle selection.
