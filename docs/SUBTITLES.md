# Finding subtitles for a movie or episode

## Connect a library

Open **Settings → Overview → Guided setup**. For movies choose Radarr, for TV choose Sonarr, or select both. Paste the complete address that Sublexarr can reach, such as `http://radarr:7878` or `https://media.example.org/sonarr`. Paste the API key or choose the app’s `config.xml`. Sublexarr reads the key in the browser. Check the destination before testing.

Choose your languages in priority order. **Full dialogue** accepts regular subtitles and captions with sound cues. **Hearing impaired** requests those cues. **Forced only** usually covers signs or foreign dialogue. Review and save. New titles in each selected library get the preset. The optional bulk assignment only touches titles that have no profile.

Skip both managers by using [Folders](FOLDERS.md). You can save local libraries, apply profiles and prepare subtitles for individual titles. The following steps cover manager-connected libraries.

## Fix one title

On a movie, select **Subtitles**. On a series, expand a season. **Available** shows files and embedded tracks. **Wanted by profile** lists the languages the profile still needs. A series can have subtitles and still need another language.

Use **Show all tracks** to see languages hidden by the profile on a movie or across the series. **Show wanted only** narrows the episode list to outstanding requests. Both switches leave the profile unchanged.

Click a wanted language to open the subtitle dialog with that language selected. **Manual search** opens the provider search for any movie or episode, even when the profile prefers translation or has no outstanding requests.

- **Search providers** uses your profile by default. Choose a language to override the profile for this request, including a language you have never enabled. Without a profile, pick a language first. Select **Search**, check the release and choose a result. Filtering the results does not contact the providers again.
- **Upload** lets you select your own subtitle file and check the language and type before submitting. An episode selected from the show page takes precedence over a number in the filename.
- **Translate** uses an indexed subtitle file or embedded track, including one hidden by the profile. Check the source, target language and service before choosing **Start translation**. With no source, upload or find one first. With no configured service, follow the link to translation settings.

When a download, upload or translation could replace an indexed external file, review the warning before continuing. This check also includes hidden tracks. Rescan first if another app has changed files since the last scan.

**Find missing** runs the existing automatic search rules. Add download sources in **Settings → Providers → Download sources**. See the [provider notes](SUBTITLE-PROVIDERS.md) for access requirements and known limitations.

## Choose how translation works

Configure your service in **Settings → AI Integration**. The service and credentials are shared. Turn on **Show Advanced** to change request limits and see the advanced profile preferences. **Settings → Subtitles → Profiles → Edit** controls two separate preferences.

| Preference | Effect |
| --- | --- |
| Open translation first | Opens the Translate tab for this profile. You still choose when to submit. |
| Advanced settings → Translate local subtitles before searching providers | With automatic fallback enabled, use a matching local source file or embedded track before requesting a download. This can send subtitles to your service and spend credits unattended. |

Both preferences start off. Apply changes and save the profile. Automatic translation also requires **Translate automatically when a subtitle is missing** under the service settings, where you choose the source language. That switch enables fallback across profiles. An automatic upgrade never uses this translation path. If local translation fails during a search, Sublexarr can still try providers without sending the same request for translation twice in that search.

## Check a missing track

1. Toggle subtitles off in the player. If the words remain, they may be part of the picture. The stream scanner cannot extract these. A player can also load an external file or an online subtitle.
2. Choose **Inspect tracks**. This reads the video header on the Sublexarr server. Verify the reported language, codec and any format exclusions. A track with no reliable label can appear as unknown. Image tracks such as PGS and VobSub need OCR and suitable language data.
3. Choose **Scan Disk**. Reveal any tracks marked hidden by the profile. Under **Settings → Subtitles → Files**, check **Treat Embedded Subtitles as Downloaded**, **Show Only Desired Languages** and the format filters under **Show Advanced**.
4. If the video is inaccessible, check the media mount, read permissions and path mappings under **Settings → Library**. Writing a separate subtitle file also requires write permission. A successful API test only verifies the manager connection. Live updates connect separately in the background.

For the individual manager settings, **Address** accepts a hostname or URL. **Base URL** is only a reverse proxy path such as `/radarr`. Leave it blank on a normal direct connection. If a key has appeared in a screenshot or diagnostic URL, regenerate it in the manager and update every client that uses it.
