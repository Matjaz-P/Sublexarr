import { useState } from "react";
import { Link } from "react-router";
import {
  ActionIcon,
  Badge,
  Button,
  Container,
  Group,
  Loader,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { useDocumentTitle } from "@mantine/hooks";
import {
  faChevronRight,
  faFolderOpen,
  faMagnifyingGlass,
  faWandMagicSparkles,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLanguageProfiles, useSystemSettings } from "@/apis/hooks";
import { useEnabledLanguages } from "@/utilities/languages";
import { AdvancedToggle } from "./components/Advanced";
import { translatorOption } from "./Providers/options";
import { useAdvancedPreference } from "./utilities/advanced";
import { categories } from "./navigation";
import styles from "./Overview.module.scss";

const directory = [
  {
    title: "Scan a folder",
    category: "Library",
    to: "/folders",
    keywords: "local standalone NAS media library missing subtitles",
    advanced: false,
    extra: "",
  },
  ...categories.flatMap((category) =>
    category.pages.map((page) => ({
      title: page.label,
      category: category.label,
      to: "/settings/" + category.path + "/" + page.path,
      keywords: page.keywords,
      advanced: !!page.advanced,
      extra: page.advancedKeywords ?? "",
    })),
  ),
];

const findPages = (filter: string) => {
  const words = filter.split(/\s+/);
  return directory.flatMap((page) => {
    const primary = [page.category, page.title, page.keywords]
      .join(" ")
      .toLowerCase();
    const matches = (text: string) =>
      words.every((word) => text.includes(word));
    if (!matches(primary + " " + page.extra)) return [];
    const reveal = !matches(primary);
    return [
      {
        ...page,
        advanced: page.advanced || reveal,
        to: page.to + (reveal ? "?advanced=1" : ""),
      },
    ];
  });
};

const SettingsOverview = () => {
  const { data: settings, isError } = useSystemSettings();
  const { data: languages } = useEnabledLanguages();
  const { data: profiles } = useLanguageProfiles();
  const [advanced, setAdvanced] = useAdvancedPreference();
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
  const needsKey =
    (translator.translator_type === "gemini" &&
      !translator.gemini_keys?.some((key) => key.trim())) ||
    (translator.translator_type === "openai" &&
      !translator.openai_cloud_api_key?.trim()) ||
    (translator.translator_type === "claude" &&
      !translator.claude_api_key?.trim());
  const summaries: Record<string, string> = {
    library:
      categories
        .find((category) => category.path === "library")
        ?.pages.filter((page) => page.status && general[page.status])
        .map((page) => page.label)
        .join(" · ") || "No apps enabled",
    subtitles:
      [
        languages.map((language) => language.name).join(", "),
        profiles?.map((profile) => profile.name).join(", "),
      ]
        .filter(Boolean)
        .join(" · ") || "No languages selected",
    providers: sourceCount ? sourceCount + " enabled" : "No sources enabled",
    ai: [
      provider,
      target?.name || "Choose a target",
      needsKey
        ? "Add an API key"
        : translator.translate_fallback_enabled
          ? "Automatic fallback"
          : "Manual only",
    ]
      .filter(Boolean)
      .join(" · "),
  };
  const filter = query.trim().toLowerCase();
  const results = findPages(filter);
  return (
    <Container size="lg" py="xl" px="lg">
      <Stack gap="lg">
        <Group justify="space-between">
          <Title order={2}>Settings</Title>
          <Button
            component={Link}
            to="/settings/setup"
            variant="light"
            leftSection={<FontAwesomeIcon icon={faWandMagicSparkles} />}
          >
            Guided setup
          </Button>
        </Group>
        <Group justify="space-between">
          <TextInput
            flex="1 1 16rem"
            aria-label="Find a setting"
            placeholder="Find a setting, including advanced options"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            leftSection={<FontAwesomeIcon icon={faMagnifyingGlass} />}
            rightSection={
              query && (
                <ActionIcon
                  aria-label="Clear search"
                  variant="subtle"
                  color="gray"
                  onClick={() => setQuery("")}
                >
                  <FontAwesomeIcon icon={faXmark} />
                </ActionIcon>
              )
            }
          />
          <AdvancedToggle checked={advanced} onChange={setAdvanced} />
        </Group>
        {filter ? (
          <section aria-label="Settings search results">
            <Text size="sm" c="dimmed" mb="sm" role="status">
              {results.length
                ? `${results.length} matching ${results.length === 1 ? "page" : "pages"}`
                : "No match. Try “sync”, “Gemini” or “folder”."}
            </Text>
            {results.map(({ title, to, category, advanced }) => (
              <Link className={styles.row} key={to} to={to}>
                <div className={styles.copy}>
                  <Text size="xs" c="dimmed">
                    {category}
                  </Text>
                  <Text fw={500}>{title}</Text>
                </div>
                {advanced && <Badge variant="light">Advanced</Badge>}
                <FontAwesomeIcon icon={faChevronRight} size="xs" />
              </Link>
            ))}
          </section>
        ) : (
          <>
            <div className={styles.grid}>
              {categories.map(({ path, label, icon, description, pages }) => (
                <section key={path} className={styles.card} aria-label={label}>
                  <Link className={styles.heading} to={"/settings/" + path}>
                    <ThemeIcon size="lg" variant="light" radius="md">
                      <FontAwesomeIcon icon={icon} />
                    </ThemeIcon>
                    <Title order={4} flex={1}>
                      {label}
                    </Title>
                    <FontAwesomeIcon icon={faChevronRight} size="xs" />
                  </Link>
                  <Text size="sm" c="dimmed" mt="xs">
                    {description}
                  </Text>
                  {summaries[path] && (
                    <Text size="sm" mt="xs" truncate title={summaries[path]}>
                      {summaries[path]}
                    </Text>
                  )}
                  <Group className={styles.links} gap="xs">
                    {path === "library" && (
                      <Link to="/folders">
                        <FontAwesomeIcon icon={faFolderOpen} /> Scan a folder
                      </Link>
                    )}
                    {pages
                      .filter((page) => advanced || !page.advanced)
                      .map((page) => (
                        <Link
                          key={page.path}
                          to={"/settings/" + path + "/" + page.path}
                        >
                          {page.label}
                        </Link>
                      ))}
                  </Group>
                </section>
              ))}
            </div>
            <Group gap="md">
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
                  Windows desktop app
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
                  subtitles to check English tracks, or Organize files to match
                  and convert existing subtitles.
                </Text>
                <Text size="sm" c="dimmed">
                  Scanning and OCR are local. Only confirmed translations send
                  dialogue to Gemini. The desktop app uses its own key.
                </Text>
              </Stack>
            )}
          </>
        )}
      </Stack>
    </Container>
  );
};
export default SettingsOverview;
