import { useState } from "react";
import { Link } from "react-router";
import {
  Badge,
  Button,
  Container,
  Group,
  Loader,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useDocumentTitle } from "@mantine/hooks";
import {
  faArrowRight,
  faChevronRight,
  faClosedCaptioning,
  faLanguage,
  faMagnifyingGlass,
  faServer,
  faSliders,
  faWandMagicSparkles,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLanguageProfiles, useSystemSettings } from "@/apis/hooks";
import { useEnabledLanguages } from "@/utilities/languages";
import { translatorOption } from "./Providers/options";
import styles from "./Overview.module.scss";

const directory = [
  ["Sonarr", "library/sonarr", "series shows server connection paths"],
  ["Radarr", "library/radarr", "movies films server connection paths"],
  ["Jellyfin", "integrations/jellyfin", "refresh library"],
  ["Plex", "integrations/plex", "refresh library webhook"],
  [
    "Subtitle languages",
    "languages/general",
    "enabled audio embedded tracks unknown selection",
  ],
  [
    "Language profiles",
    "languages/profiles",
    "automatic wanted rules required languages forced tags",
  ],
  ["Language mappings", "languages/mappings", "variants region"],
  ["Download providers", "providers/subtitles", "search sources opensubtitles"],
  [
    "AI translation",
    "providers/translation",
    "gemini openai claude api key fallback batch model target language",
  ],
  ["Provider protection", "providers/protection", "captcha"],
  ["Metadata providers", "providers/metadata", "metadata"],
  ["Provider options", "providers/advanced", "advanced"],
  [
    "Subtitle files",
    "subtitles/files",
    "location naming folder format srt pgs vobsub embedded ocr",
  ],
  [
    "Search and upgrades",
    "subtitles/search",
    "minimum score matching performance",
  ],
  [
    "Subtitle processing",
    "subtitles/processing",
    "timing sync whisper cleanup ffsubsync post processing",
  ],
  ["Notifications", "notifications", "alerts apprise"],
  [
    "Application and security",
    "application/general",
    "password jobs proxy port host cors webhook authentication",
  ],
  ["Appearance", "application/ui", "theme tour page size"],
  ["Scheduling", "application/scheduler", "index scan backup frequency"],
  ["Maintenance", "application/maintenance", "debug logging"],
] as const;

const SettingsOverview = () => {
  const { data: settings, isError } = useSystemSettings();
  const { data: languages } = useEnabledLanguages();
  const { data: profiles } = useLanguageProfiles();
  const [query, setQuery] = useState("");
  const [desktopOpen, setDesktopOpen] = useState(false);
  useDocumentTitle(
    `Settings · ${settings?.general.instance_name ?? "Sublexarr"}`,
  );
  if (isError)
    return (
      <Text p="xl">
        Could not load settings. Check the connection and reload.
      </Text>
    );
  if (!settings) return <Loader m="xl" />;
  const { general, translator } = settings;
  const connected = general.use_sonarr || general.use_radarr;
  const provider = translatorOption.find(
    (p) => p.value === translator.translator_type,
  )?.label;
  const target = languages.find((l) => l.code2 === translator.preferred_target);
  const sourceCount = general.enabled_providers?.length ?? 0;
  const rows = [
    {
      title: "Subtitle languages",
      icon: faClosedCaptioning,
      path: "languages/general",
      description:
        languages.map((l) => l.name).join(", ") ||
        "Choose the languages you want to use",
    },
    {
      title: "Language profiles",
      icon: faSliders,
      path: "languages/profiles",
      description: profiles?.length
        ? profiles.map((p) => p.name).join(", ")
        : "Choose what to look for automatically",
    },
    {
      title: "Download providers",
      icon: faServer,
      path: "providers/subtitles",
      description: sourceCount
        ? `${sourceCount} enabled`
        : "Choose where to search for subtitles",
    },
    {
      title: "AI translation",
      icon: faLanguage,
      path: "providers/translation",
      description: [
        provider,
        target?.name || "Choose a target",
        translator.translator_type === "gemini" &&
        !translator.gemini_keys?.length
          ? "Add an API key"
          : translator.translate_fallback_enabled
            ? "Automatic fallback"
            : "Manual only",
      ]
        .filter(Boolean)
        .join(" · "),
    },
    {
      title: "Files and playback",
      icon: faWandMagicSparkles,
      path: "subtitles/files",
      description:
        general.subfolder === "current"
          ? "Save next to the video"
          : general.subfolder_custom || "Choose where to save subtitles",
    },
  ];
  const filter = query.trim().toLowerCase();
  const results = directory.filter(([title, , keywords]) =>
    filter
      .split(/\s+/)
      .every((word) => (title + " " + keywords).toLowerCase().includes(word)),
  );
  return (
    <Container size="md" py="xl" px="lg">
      <Stack gap="lg">
        <Group justify="space-between">
          <Title order={2}>Settings</Title>
          <TextInput
            aria-label="Find a setting"
            placeholder="Find a setting"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            leftSection={<FontAwesomeIcon icon={faMagnifyingGlass} />}
          />
        </Group>
        {filter ? (
          <section aria-label="Settings search results">
            <Text size="sm" c="dimmed" mb="sm" role="status">
              {results.length
                ? `${results.length} matching ${results.length === 1 ? "page" : "pages"}`
                : "No match. Try “sync”, “Gemini” or “folder”."}
            </Text>
            {results.map(([title, path]) => (
              <Link className={styles.row} key={path} to={`/settings/${path}`}>
                <Text fw={500} flex={1}>
                  {title}
                </Text>
                <FontAwesomeIcon icon={faChevronRight} size="xs" />
              </Link>
            ))}
          </section>
        ) : (
          <>
            <section className={styles.library}>
              <Group gap="sm">
                <Title order={4}>Media library</Title>
                {general.use_sonarr && (
                  <Badge variant="light">Sonarr enabled</Badge>
                )}
                {general.use_radarr && (
                  <Badge variant="light">Radarr enabled</Badge>
                )}
              </Group>
              <Text c="dimmed" size="sm" mt={4}>
                {connected
                  ? "Manage connections and the paths used to find your files."
                  : "Connect Sonarr for TV shows or Radarr for movies. You can use either one or both."}
              </Text>
              <Group mt="md" gap="xs">
                <Button
                  component={Link}
                  to="/settings/library/sonarr"
                  variant={connected ? "light" : "filled"}
                  rightSection={<FontAwesomeIcon icon={faArrowRight} />}
                >
                  {general.use_sonarr ? "Manage Sonarr" : "Set up Sonarr"}
                </Button>
                <Button
                  component={Link}
                  to="/settings/library/radarr"
                  variant={connected ? "light" : "filled"}
                  rightSection={<FontAwesomeIcon icon={faArrowRight} />}
                >
                  {general.use_radarr ? "Manage Radarr" : "Set up Radarr"}
                </Button>
                {import.meta.env.VITE_SUBLEXARR_SAMPLE === "true" && (
                  <Button component={Link} to="/sample-search" variant="subtle">
                    Try sample search
                  </Button>
                )}
                {!connected && (
                  <Button
                    variant="subtle"
                    aria-expanded={desktopOpen}
                    aria-controls="folder-setup"
                    onClick={() => setDesktopOpen((open) => !open)}
                  >
                    Use a folder instead
                  </Button>
                )}
              </Group>
              {!connected && (
                <Stack
                  id="folder-setup"
                  display={desktopOpen ? undefined : "none"}
                  mt="md"
                  gap={4}
                >
                  <Text fw={600}>Sublexarr Desktop for Windows</Text>
                  <Text size="sm">
                    Open Sublexarr-Organizer.exe on the PC that can access your
                    files. Choose a local or NAS folder. Use Find Slovenian
                    subtitles to check English tracks, or Organize files to
                    match and convert existing subtitles.
                  </Text>
                  <Text size="sm" c="dimmed">
                    Scanning and OCR are local. Only confirmed translations send
                    dialogue to Gemini. The desktop app uses its own key.
                  </Text>
                </Stack>
              )}
            </section>
            <section aria-label="Subtitle settings">
              <Title order={4} mb="xs">
                Subtitle settings
              </Title>
              {rows.map(({ title, path, description, icon }) => (
                <Link
                  className={styles.row}
                  to={`/settings/${path}`}
                  key={path}
                >
                  <FontAwesomeIcon icon={icon} className={styles.icon} />
                  <div className={styles.copy}>
                    <Text fw={500}>{title}</Text>
                    <Text size="sm" c="dimmed" truncate>
                      {description}
                    </Text>
                  </div>
                  <FontAwesomeIcon icon={faChevronRight} size="xs" />
                </Link>
              ))}
            </section>
            <Group gap="lg" className={styles.links}>
              <Link to="/settings/integrations/jellyfin">Jellyfin</Link>
              <Link to="/settings/integrations/plex">Plex</Link>
              <Link to="/settings/application/general">
                Access and security
              </Link>
              <Link to="/settings/application/ui">Appearance</Link>
            </Group>
          </>
        )}
      </Stack>
    </Container>
  );
};

export default SettingsOverview;
