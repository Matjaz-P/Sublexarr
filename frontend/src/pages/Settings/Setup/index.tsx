import { useState } from "react";
import { Link } from "react-router";
import {
  Alert,
  Autocomplete,
  Badge,
  Button,
  Checkbox,
  Code,
  Container,
  Divider,
  Group,
  Loader,
  MultiSelect,
  Paper,
  Radio,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { useDocumentTitle, useLocalStorage } from "@mantine/hooks";
import {
  faCheck,
  faFilm,
  faFolderOpen,
  faTv,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useQuery } from "@tanstack/react-query";
import {
  useLanguages,
  useSettingsMutation,
  useSystemSettings,
} from "@/apis/hooks";
import api from "@/apis/raw";
import { collectionApi, ScanOptions } from "@/apis/raw/collection";
import { usePrompt } from "@/utilities/routers";
import { ArrApiKey } from "../components/ArrApiKey";
import {
  arrConnection,
  failureMessage,
  Manager,
} from "../components/arrEndpoint";
import { FormContext, FormValues } from "../utilities/FormValues";
import { SettingsProvider } from "../utilities/SettingsProvider";
import styles from "./setup.module.scss";

const managers = { radarr: "Radarr", sonarr: "Sonarr" } as const;
const sources = [
  ["radarr", faFilm, "Radarr", "Sync movies"],
  ["sonarr", faTv, "Sonarr", "Sync TV series"],
  ["folder", faFolderOpen, "Folder", "Scan without an account"],
] as const;
const presets = [
  [
    "standard",
    "Full dialogue",
    "Accept standard subtitles or captions with sound cues.",
  ],
  [
    "sdh",
    "Hearing impaired (SDH)",
    "Require captions with speaker names and sound cues.",
  ],
  [
    "forced",
    "Forced only",
    "Look for subtitles marked forced, usually for foreign dialogue or signs.",
  ],
] as const;

const Setup = () => {
  const { data, isError } = useSystemSettings();
  useDocumentTitle("Guided setup · Sublexarr");
  if (isError)
    return (
      <Alert color="red">
        Settings could not be loaded. Reload to try again.
      </Alert>
    );
  if (!data) return <Loader m="xl" />;
  return (
    <SettingsProvider value={data}>
      <Wizard settings={data} />
    </SettingsProvider>
  );
};

const Wizard = ({ settings }: { settings: Settings }) => {
  const form = useForm<FormValues>({
    initialValues: { settings: {}, hooks: {} },
  });
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState<Manager[]>([]);
  const [local, setLocal] = useState(false);
  const [, selectLibrary] = useLocalStorage<string>({
    key: "folder-library",
    defaultValue: "",
  });
  const [folder, setFolder] = useState("");
  const [recursive, setRecursive] = useState(true);
  const [embedded, setEmbedded] = useState(true);
  const [wanted, setWanted] = useState<string[]>([]);
  const [translate, setTranslate] = useState(false);
  const [preset, setPreset] = useState("standard");
  const [assign, setAssign] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState<Record<string, unknown>>({});
  const [, remember] = useLocalStorage<ScanOptions>({
    key: "folder-scan-options",
  });
  const [, rememberLanguage] = useLocalStorage<string>({
    key: "folder-language",
  });
  const { data: languages, isError: languageError } = useLanguages();
  const options = useQuery({
    queryKey: ["folder-options"],
    queryFn: collectionApi.options,
    enabled: local,
  });
  const save = useSettingsMutation({ silent: true });
  const done = step === 3;
  const hasSource = local || selected.length > 0;
  usePrompt(
    !done && hasSource,
    "Leave setup? Your unsaved choices will be discarded.",
  );

  const choices = (
    local
      ? Object.entries(options.data?.languages ?? {}).map(([value, label]) => ({
          value,
          label,
        }))
      : (languages ?? []).map(({ code2, name }) => ({
          value: code2,
          label: name,
        }))
  ).sort((a, b) => a.label.localeCompare(b.label));
  const names = wanted
    .map((code) => choices.find((item) => item.value === code)?.label ?? code)
    .join(", ");
  const checkEmbedded = embedded && (!local || !!options.data?.canProbe);
  const toggle = (choice: Manager | "folder") => {
    setError("");
    if (choice === "folder") {
      setLocal(!local);
      setSelected([]);
      setWanted([]);
    } else {
      if (local) setWanted([]);
      setLocal(false);
      setSelected((prev) =>
        prev.includes(choice)
          ? prev.filter((key) => key !== choice)
          : [...prev, choice],
      );
    }
  };

  const [urls, setUrls] = useState(() => {
    const initial = (key: Manager) => {
      const conn = arrConnection(key, settings, {});
      if (!settings.general[`use_${key}`]) return "";
      return conn.path
        ? `${conn.protocol}://${conn.path.slice(0, -1)}`
        : settings[key].ip;
    };
    return { sonarr: initial("sonarr"), radarr: initial("radarr") };
  });
  const target = (key: Manager) =>
    arrConnection(key, settings, {
      ...form.values.settings,
      [`settings-${key}-ip`]: urls[key],
      [`settings-${key}-base_url`]: "",
    });

  const next = async () => {
    setError("");
    if (step === 0 && !local) {
      setBusy(true);
      const connections: Record<string, unknown> = {};
      try {
        for (const key of selected) {
          const {
            protocol,
            path,
            apikey,
            ip,
            port,
            ssl,
            base,
            error: invalid,
          } = target(key);
          if (!path || !protocol || !apikey) {
            setError(managers[key] + " — " + (invalid || "Enter an API key."));
            return;
          }
          const response = await api.utils.urlTest(protocol, path, { apikey });
          if (
            !response.status ||
            !/^\d+(?:\.\d+){0,4}$/.test(response.version)
          ) {
            setError(failureMessage(response.code, managers[key]));
            return;
          }
          const prefix = `settings-${key}-`;
          Object.assign(connections, {
            [prefix + "ip"]: ip,
            [prefix + "port"]: port,
            [prefix + "ssl"]: ssl,
            [prefix + "base_url"]: "/" + base,
            [prefix + "apikey"]: apikey,
          });
        }
        setVerified(connections);
      } catch {
        setError(
          "Connection test did not finish. Check that the server is reachable from Sublexarr.",
        );
        return;
      } finally {
        setBusy(false);
      }
    }
    if (step === 2) {
      setBusy(true);
      try {
        if (local) {
          const scan = {
            folder: folder.trim(),
            recursive,
            embedded: checkEmbedded,
          };
          await collectionApi.start(scan);
          selectLibrary("");
          remember(scan);
          rememberLanguage(wanted[0]);
        } else {
          await save.mutateAsync({
            ...verified,
            "setup-managers": selected,
            "setup-languages": wanted,
            "setup-preset": preset,
            "setup-translate": translate,
            "setup-assign": assign,
            "setup-embedded": embedded,
          });
        }
        setVerified({});
        form.reset();
      } catch {
        setError(
          local
            ? "Could not start the scan. Check the folder or wait for the current scan to finish."
            : "Could not finish setup. Your choices are still here. Check the settings and retry.",
        );
        return;
      } finally {
        setBusy(false);
      }
    }
    setStep(step + 1);
  };

  return (
    <FormContext.Provider value={form}>
      <Container size="sm" py="xl" px="md">
        <Stack gap="lg">
          <Group justify="space-between">
            <Title order={2}>Set up Sublexarr</Title>
            <Button
              component={Link}
              to="/settings/overview"
              size="xs"
              variant="subtle"
            >
              {done ? "Settings" : "Skip setup"}
            </Button>
          </Group>
          <ol className={styles.steps} aria-label="Setup progress">
            {["Library", "Subtitles", "Review"].map((label, index) => (
              <li
                key={label}
                aria-current={step === index ? "step" : undefined}
                data-reached={index <= step}
              >
                <span>
                  {step > index ? (
                    <FontAwesomeIcon icon={faCheck} />
                  ) : (
                    index + 1
                  )}
                </span>
                {label}
              </li>
            ))}
          </ol>
          <Paper withBorder p="lg" radius="md">
            <fieldset disabled={busy} className={styles.fields}>
              <Stack gap="md">
                {step === 0 && (
                  <>
                    <Title order={3}>Where are your videos?</Title>
                    <Text size="sm" c="dimmed">
                      Connect one or both apps, or scan a folder on this server
                      or a mounted NAS.
                    </Text>
                    <div className={styles.sources}>
                      {sources.map(([id, icon, label, description]) => (
                        <button
                          type="button"
                          key={id}
                          aria-pressed={
                            id === "folder" ? local : selected.includes(id)
                          }
                          onClick={() => toggle(id)}
                          className={styles.source}
                        >
                          <FontAwesomeIcon icon={icon} />
                          <strong>{label}</strong>
                          <Text size="xs" c="dimmed">
                            {description}
                          </Text>
                        </button>
                      ))}
                    </div>
                    {selected.map((key) => {
                      const endpoint = target(key);
                      return (
                        <Stack key={key} gap="xs">
                          <TextInput
                            label={managers[key] + " server URL"}
                            placeholder={
                              key === "sonarr"
                                ? "http://sonarr:8989"
                                : "http://radarr:7878"
                            }
                            autoComplete="off"
                            value={urls[key]}
                            onChange={(event) => {
                              setUrls({
                                ...urls,
                                [key]: event.currentTarget.value,
                              });
                              setError("");
                            }}
                          />
                          {urls[key] && (
                            <Text
                              size="sm"
                              c={endpoint.error ? "red" : "dimmed"}
                              style={{ overflowWrap: "anywhere" }}
                            >
                              {endpoint.error ||
                                `Test destination · ${endpoint.protocol}://${endpoint.path}`}
                            </Text>
                          )}
                          <ArrApiKey service={managers[key]} />
                        </Stack>
                      );
                    })}
                    {selected.length > 0 && (
                      <Text size="sm" c="dimmed">
                        Use an address reachable from Sublexarr. In Docker, use
                        the app’s service name or the host IP. You can map
                        different file paths after setup.
                      </Text>
                    )}
                    {local &&
                      (options.isPending ? (
                        <Loader size="sm" />
                      ) : options.data?.available ? (
                        <>
                          <Autocomplete
                            label="Subfolder"
                            description={
                              <span>
                                Under <Code>{options.data.root}</Code>
                              </span>
                            }
                            placeholder="All folders"
                            value={folder}
                            onChange={setFolder}
                            data={options.data.folders}
                            clearable
                            limit={40}
                          />
                          <Checkbox
                            label="Include subfolders"
                            checked={recursive}
                            onChange={(event) =>
                              setRecursive(event.currentTarget.checked)
                            }
                          />
                        </>
                      ) : (
                        <Alert color="orange">
                          The media folder is unavailable. Mount your library at{" "}
                          {options.data?.root || "/shared/media"} on the
                          Sublexarr server.
                        </Alert>
                      ))}
                  </>
                )}
                {step === 1 && (
                  <>
                    <Title order={3}>Which subtitles do you want?</Title>
                    {!local && (
                      <Group gap="xs">
                        {selected.map((key) => (
                          <Badge key={key} color="teal" variant="light">
                            {managers[key]} API verified
                          </Badge>
                        ))}
                      </Group>
                    )}
                    {local ? (
                      <Select
                        label="Check for this language"
                        placeholder="Choose a language"
                        data={choices}
                        value={wanted[0] ?? null}
                        onChange={(value) => setWanted(value ? [value] : [])}
                        searchable
                        allowDeselect={false}
                      />
                    ) : (
                      <MultiSelect
                        label="Subtitle languages"
                        description="Look for each selected language."
                        placeholder={wanted.length ? "" : "Choose languages"}
                        data={choices}
                        value={wanted}
                        onChange={setWanted}
                        searchable
                      />
                    )}
                    {!local && languageError && (
                      <Text c="red">
                        Could not load the language list. Reload and retry.
                      </Text>
                    )}
                    {!local && (
                      <Radio.Group
                        label="Preset"
                        value={preset}
                        onChange={setPreset}
                      >
                        <Stack gap="sm" mt="xs">
                          {presets.map(([value, label, description]) => (
                            <Radio
                              key={value}
                              value={value}
                              label={label}
                              description={description}
                            />
                          ))}
                        </Stack>
                      </Radio.Group>
                    )}
                    {!local && (
                      <Checkbox
                        label="Open translation first"
                        checked={translate}
                        onChange={(event) =>
                          setTranslate(event.currentTarget.checked)
                        }
                        description="Start on Translate instead of Search when you open a title’s subtitles. You confirm each translation."
                      />
                    )}
                    {local ? (
                      <Checkbox
                        label="Check tracks inside video files"
                        checked={checkEmbedded}
                        disabled={!options.data?.canProbe}
                        description={
                          options.data?.canProbe
                            ? "Also scan separate subtitle files."
                            : "Install PyAV to read embedded tracks."
                        }
                        onChange={(event) =>
                          setEmbedded(event.currentTarget.checked)
                        }
                      />
                    ) : (
                      <Checkbox
                        label="Count subtitles inside video files"
                        checked={embedded}
                        disabled={settings.general.use_embedded_subs}
                        description="Already indexed tracks remain available. Change indexing and format exclusions in Subtitle files."
                        onChange={(event) =>
                          setEmbedded(event.currentTarget.checked)
                        }
                      />
                    )}
                  </>
                )}
                {step === 2 && (
                  <>
                    <Title order={3}>Review your choices</Title>
                    {local ? (
                      <Text>
                        Folder · {folder || "All folders"}
                        {recursive ? " · Include subfolders" : ""}
                      </Text>
                    ) : (
                      selected.map((key) => (
                        <Text key={key} style={{ overflowWrap: "anywhere" }}>
                          {managers[key]} ·{" "}
                          {String(verified[`settings-${key}-ip`])} · Port{" "}
                          {String(verified[`settings-${key}-port`])}
                        </Text>
                      ))
                    )}
                    <Text fw={600}>{names}</Text>
                    {!local && (
                      <Text>
                        {presets.find(([id]) => id === preset)?.[1]} ·{" "}
                        {translate ? "Translation first" : "Search first"}
                      </Text>
                    )}
                    <Text size="sm">
                      {checkEmbedded
                        ? "Embedded tracks and separate files"
                        : "Separate subtitle files only"}
                    </Text>
                    {local ? (
                      <Text size="sm" c="dimmed">
                        This replaces the quick scan results. Choose Add library
                        in Folders to save this folder with a profile and
                        schedule.
                      </Text>
                    ) : (
                      <>
                        <Text size="sm">
                          This preset becomes the default for new titles in the
                          selected libraries. Your existing profiles stay
                          intact.
                        </Text>
                        <Checkbox
                          checked={assign}
                          onChange={(event) =>
                            setAssign(event.currentTarget.checked)
                          }
                          label="Also apply to existing titles without a profile"
                        />
                        <Text size="sm" c="dimmed">
                          Existing download providers and automation stay
                          unchanged. No translation service is added.
                        </Text>
                      </>
                    )}
                  </>
                )}
                {done && (
                  <>
                    <Title order={3}>
                      {local ? "Folder scan started" : "Library settings saved"}
                    </Title>
                    <Text size="sm">
                      {local
                        ? "Follow progress in Folders."
                        : "Live updates connect in the background. Sublexarr needs read access to your video files to detect existing subtitles."}
                    </Text>
                    <Group>
                      {local ? (
                        <Button component={Link} to="/folders">
                          View scan
                        </Button>
                      ) : (
                        selected.map((key) => (
                          <Button
                            component={Link}
                            key={key}
                            to={key === "radarr" ? "/movies" : "/series"}
                          >
                            {key === "radarr" ? "View movies" : "View series"}
                          </Button>
                        ))
                      )}
                    </Group>
                    {!local && (
                      <>
                        <Divider />
                        <Text fw={600}>Optional next steps</Text>
                        <Group>
                          {selected.map((key) => (
                            <Button
                              variant="light"
                              component={Link}
                              key={key}
                              to={`/settings/library/${key}`}
                            >
                              {managers[key]} path mappings
                            </Button>
                          ))}
                          <Button
                            component={Link}
                            to="/settings/providers/subtitles"
                            variant="light"
                          >
                            Add download providers
                          </Button>
                          <Button
                            component={Link}
                            to="/settings/ai/provider"
                            variant="light"
                          >
                            Set up translation
                          </Button>
                        </Group>
                      </>
                    )}
                  </>
                )}
                {error && (
                  <Alert role="alert" color="red">
                    {error}
                  </Alert>
                )}
                {!done && (
                  <>
                    <Divider />
                    <Group justify="space-between">
                      {step > 0 ? (
                        <Button
                          variant="default"
                          onClick={() => {
                            setStep(step - 1);
                            setError("");
                          }}
                        >
                          Back
                        </Button>
                      ) : (
                        <Button
                          variant="subtle"
                          component={Link}
                          to="/settings/overview"
                        >
                          All settings
                        </Button>
                      )}
                      <Button
                        loading={busy}
                        disabled={
                          step === 0
                            ? !hasSource || (local && !options.data?.available)
                            : !wanted.length
                        }
                        onClick={() => void next()}
                      >
                        {step === 2
                          ? local
                            ? "Start scan"
                            : "Save setup"
                          : step === 0 && !local && hasSource
                            ? "Test and continue"
                            : "Continue"}
                      </Button>
                    </Group>
                  </>
                )}
              </Stack>
            </fieldset>
          </Paper>
        </Stack>
      </Container>
    </FormContext.Provider>
  );
};

export default Setup;
