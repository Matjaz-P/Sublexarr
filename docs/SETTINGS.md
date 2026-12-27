# Settings guide

Start with **Settings → Overview → Guided setup**. Choose a folder for a read-only scan, Sonarr for TV, Radarr for movies, or both managers. For automatic searches, choose your languages, save a profile and enable at least one download source. AI translation is optional.

For a standalone library, open **Folders → Add library**. Choose a profile and rescan interval for each folder. The [folder guide](FOLDERS.md) covers profile rules, one-off actions and read-only mounts.

## Where to find each setting

| Category | Everyday settings | With Show Advanced |
| --- | --- | --- |
| Library | Sonarr, Radarr, Plex and Jellyfin connections, path mappings, monitored downloads and a shortcut to scan a folder | Manager timeouts, excluded tags, sync filters and deferred searching |
| Subtitles | Enabled languages, profiles, default assignment, where to save files and how to count embedded tracks | Language mappings, unidentified tracks, tag assignment, profile restrictions, file naming, format exclusions, parser and permissions |
| Providers | Choose download sources and configure their accounts | Captcha services, metadata providers and certificate validation |
| AI Integration | Choose the translation provider, model, credentials, target language and automatic fallback | Translation score, batch size, timeout and attribution where supported |
| Automation | Upgrades, scheduled searches and notification services | Matching scores, performance, disk indexing, sync intervals, notification options, synchronization and post-processing |
| System | Instance name, authentication, Sublexarr API key, appearance, onboarding and backups | Host and port, proxy, trusted networks, CORS, webhooks, job limits, badge display, maintenance and logs |

The separate **System tools** menu opens tasks, logs, provider status and saved backups. To change the backup schedule, open **Settings → System → Backups**.

## Show Advanced and saving

The switch starts off and remembers your preference in this browser across settings pages. Turning it off keeps the configured values in effect. It also keeps pending edits. **Save** submits all changes on the current page, including any you just hid. **Discard** restores the last saved values. In a profile editor, apply the profile first, then save the settings page.

**Find a setting** on Overview includes advanced controls. Try “proxy”, “batch” or “PGS”. A result can temporarily reveal a control without changing your preference. Links to advanced sections still work when the switch is off. If you turn the switch off while editing an advanced section, that section stays accessible until you leave.

## Connect a translator

1. Open **Settings → AI Integration** and choose a provider. Gemini, OpenAI and Claude each have their own model and API key fields. For an OpenAI-compatible service, supply its API base URL and model. Google Translate and Lingarr remain available.
2. Enter credentials for the selected provider. **Test Connection**, where available, sends one short translation using your current entries and can use quota. The Gemini test uses the first key.
3. Pick an enabled target language. You can override it for one title. Leave automatic translation off if you want to confirm every request.
4. Save, then open **Settings → Subtitles → Profiles** to set a preferred workflow. See [the subtitle guide](SUBTITLES.md) for per-title search, upload, translation and automatic fallback.

Keep API keys out of screenshots and issue reports. The key under **System → Access & security** grants access to Sublexarr itself.
