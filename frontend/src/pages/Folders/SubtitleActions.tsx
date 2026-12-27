import { useState } from "react";
import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  FileInput,
  Group,
  Paper,
  Progress,
  Select,
  Stack,
  Tabs,
  Text,
  Title,
} from "@mantine/core";
import { useSessionStorage } from "@mantine/hooks";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSystemSettings } from "@/apis/hooks";
import {
  collectionApi,
  FolderItem,
  FolderPreview,
  FolderTrack,
} from "@/apis/raw/collection";
import { Environment } from "@/utilities";
import { configured } from "@/utilities/translatorConfigured";
import { translatorOption } from "../Settings/Providers/options";

interface Props {
  scanId: string;
  preferTranslation?: boolean;
  index: number;
  item: FolderItem;
  language: string;
  languages: { value: string; label: string }[];
  onSaved: () => void;
}

type Input = Parameters<typeof collectionApi.action>[0];
type Action = Omit<Input, "index" | "scanId"> & { file?: File };
type Tool = "translate" | "convert" | "sync";
const labels = {
  search: "Search",
  upload: "Upload",
  translate: "Translate",
  convert: "Convert / OCR",
  sync: "Sync",
};
const formats = [".srt", ".ass", ".ssa", ".vtt"];

const readUpload = async (file: File) => {
  const format = file.name.split(".").pop()?.toLowerCase();
  if (
    !format ||
    !formats.includes("." + format) ||
    file.size > 10 * 1024 * 1024
  )
    throw new Error("Choose an SRT, ASS, SSA or VTT file up to 10 MiB.");
  const bytes = await file.arrayBuffer();
  const [first, second] = new Uint8Array(bytes);
  const encoding =
    first === 0xff && second === 0xfe
      ? "utf-16le"
      : first === 0xfe && second === 0xff
        ? "utf-16be"
        : "utf-8";
  try {
    return {
      format,
      text: new TextDecoder(encoding, { fatal: true }).decode(bytes),
    };
  } catch {
    throw new Error("Save the subtitle as UTF-8 before uploading it.");
  }
};

const Output = ({
  preview,
  item,
  onSaved,
  back,
}: Pick<Props, "item" | "onSaved"> & {
  preview: FolderPreview;
  back: () => void;
}) => {
  const save = useMutation({
    mutationFn: collectionApi.save,
    onSuccess: () => onSaved(),
    gcTime: 0,
  });
  const download = useMutation({
    mutationFn: collectionApi.exportFile,
    gcTime: 0,
  });
  const reason = preview.exists
    ? "This file already exists. Export a copy to keep the original."
    : !preview.writable || item.writable === false
      ? "The folder is read-only. Export a copy to your device."
      : null;
  return (
    <Stack gap="sm">
      <Title order={4}>Subtitle preview</Title>
      <Paper withBorder p="sm" style={{ overflowWrap: "anywhere" }}>
        <Text fw={600} size="sm">
          {preview.filename}
        </Text>
        <Text size="xs" c="dimmed" mb="xs">
          {preview.cues} {preview.cues === 1 ? "caption" : "captions"} · SRT
        </Text>
        <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
          {preview.sample}
        </Text>
      </Paper>
      {save.isSuccess ? (
        <Text role="status">Saved beside the video.</Text>
      ) : reason ? (
        <Alert color="orange">{reason}</Alert>
      ) : (
        <Text size="sm">
          Save creates a new subtitle file next to the video. The video and
          source track stay unchanged.
        </Text>
      )}
      {save.isError && <Alert color="red">{save.error.message}</Alert>}
      {download.isError && <Alert color="red">{download.error.message}</Alert>}
      <Group gap="xs">
        <Button
          loading={save.isPending}
          disabled={!!reason || save.isSuccess}
          onClick={() => save.mutate(preview.token)}
        >
          Save beside video
        </Button>
        <Button
          variant="light"
          loading={download.isPending}
          onClick={() => download.mutate(preview)}
        >
          Export SRT
        </Button>
        <Button
          variant="subtle"
          disabled={save.isPending || download.isPending}
          onClick={back}
        >
          Back to actions
        </Button>
      </Group>
    </Stack>
  );
};

const trackLabel = (track: FolderTrack, languages: Props["languages"]) => {
  return [
    languages.find((l) => l.value === track.language)?.label ||
      "Unknown language",
    track.forced && "Forced",
    track.hi && "SDH",
    track.embedded && "Embedded",
    track.format.toUpperCase(),
    track.name,
  ]
    .filter(Boolean)
    .join(" · ");
};

const TrackTool = ({
  item,
  languages,
  language: initial,
  tool,
  busy,
  run,
  changeTab,
}: Pick<Props, "item" | "languages" | "language"> & {
  tool: Tool;
  busy: boolean;
  run: (input: Action) => void;
  changeTab: (tab: "search" | "upload") => void;
}) => {
  const { data: settings } = useSystemSettings();
  const service = settings?.translator?.translator_type;
  const provider =
    settings?.translator &&
    configured(settings.translator) &&
    translatorOption.find((t) => t.value === service);
  const translate = tool === "translate";
  const tracks = (item.tracks ?? [])
    .map((track, i) => ({ track, i }))
    .filter(({ track }) => !track.partial || track.forced);
  const [selected, select] = useState<number>();
  const [source, setSource] = useState<string | null>(null);
  const [target, setTarget] = useState(initial);
  const [consent, setConsent] = useState<string>();
  const choice =
    tracks.find(({ i }) => i === selected) ??
    tracks.find(
      ({ track }) =>
        !track.forced && (!translate || track.language !== initial),
    ) ??
    tracks[0];
  if (!choice)
    return (
      <Alert title="A source subtitle is needed">
        Search for a subtitle, upload a file or rescan with embedded subtitles
        enabled.
        <Group mt="xs">
          <Button variant="light" onClick={() => changeTab("search")}>
            Find a source
          </Button>
          <Button variant="default" onClick={() => changeTab("upload")}>
            Upload a file
          </Button>
        </Group>
      </Alert>
    );
  const known = languages.some((l) => l.value === choice.track.language);
  const language = known ? choice.track.language : source;
  const same = translate && language === target;
  return (
    <Stack gap="sm">
      <Select
        label="Source track"
        allowDeselect={false}
        value={String(choice.i)}
        data={tracks.map(({ track, i }) => ({
          value: String(i),
          label: trackLabel(track, languages),
        }))}
        disabled={busy}
        onChange={(v) => {
          select(Number(v));
          setSource(null);
          setConsent(undefined);
        }}
      />
      {!known && (
        <Select
          label="Source language"
          description="This track has no recognized language tag."
          allowDeselect={false}
          searchable
          data={languages}
          value={source}
          disabled={busy}
          onChange={(v) => {
            setSource(v);
            setConsent(undefined);
          }}
        />
      )}
      {translate ? (
        <>
          <Select
            label="Translate to"
            searchable
            allowDeselect={false}
            value={target}
            data={languages}
            disabled={busy}
            onChange={(v) => {
              if (v) setTarget(v);
              setConsent(undefined);
            }}
            error={same && "Choose a language different from the source."}
          />
          {provider ? (
            <Checkbox
              checked={consent === service}
              disabled={busy}
              label={`Send subtitle text to ${provider.label}. This may use paid credits.`}
              onChange={(event) =>
                setConsent(event.currentTarget.checked ? service : undefined)
              }
            />
          ) : (
            <Alert color="orange">
              Choose a translation service in AI Integration.
            </Alert>
          )}
          <Anchor
            href={Environment.baseUrl + "/settings/ai/provider"}
            size="sm"
          >
            Translation settings
          </Anchor>
        </>
      ) : (
        <Text c="dimmed" size="sm">
          {tool === "convert"
            ? "Create an SRT copy. Image-based subtitles use OCR. Check the source language before converting."
            : "Align captions with the video audio and preview a separate synced SRT."}
        </Text>
      )}
      <Button
        disabled={
          !language || same || (translate && (!provider || consent !== service))
        }
        loading={busy}
        onClick={() => {
          if (!language) return;
          setConsent(undefined);
          run({
            action: tool,
            language,
            track: choice.i,
            ...(translate && { target, service }),
          });
        }}
      >
        {translate
          ? "Start translation"
          : tool === "sync"
            ? "Sync subtitles"
            : "Convert to SRT"}
      </Button>
    </Stack>
  );
};

const SubtitleActions = ({
  scanId,
  preferTranslation,
  index,
  item,
  language,
  languages,
  onSaved,
}: Props) => {
  const [tab, setTab] = useState<keyof typeof labels>(
    preferTranslation ? "translate" : "search",
  );
  const [target, setTarget] = useState(language);
  const [kind, setKind] = useState(item.kind ?? "movie");
  const [file, setFile] = useState<File | null>(null);
  const [forced, setForced] = useState(false);
  const [hi, setHi] = useState(false);
  const { data: settings } = useSystemSettings();
  const noProviders = settings?.general?.enabled_providers?.every((p) =>
    ["embeddedsubtitles", "whisperai", "bsplayer"].includes(p),
  );
  // Reopen a queued job without submitting a second paid translation. Only
  // its numeric handle belongs in session storage, never captions or tokens.
  const [storedId, rememberJob, forgetJob] = useSessionStorage<number>({
    key: `folder-subtitle-job:${scanId}:${index}`,
    getInitialValueInEffect: false,
  });
  const request = useMutation({
    gcTime: 0,
    onSuccess: ({ job }) => {
      if (job != null) rememberJob(job);
    },
    mutationFn: async ({ file, ...input }: Action) =>
      collectionApi.action({
        scanId,
        index,
        ...input,
        ...(file && (await readUpload(file))),
      }),
  });
  const changeTab = (next: keyof typeof labels) => {
    request.reset();
    setTab(next);
  };
  const back = () => {
    forgetJob();
    request.reset();
  };
  const id =
    storedId && Number.isSafeInteger(storedId) && storedId > 0
      ? storedId
      : undefined;
  const job = useQuery({
    queryKey: ["folder-subtitle-job", scanId, index, id],
    enabled: id != null,
    queryFn: () => collectionApi.job(id!),
    refetchOnMount: "always",
    placeholderData: undefined,
    gcTime: 0,
    refetchInterval: (q) =>
      !q.state.error &&
      ["pending", "running"].includes(q.state.data?.status ?? "")
        ? 1250
        : false,
  });
  if (item.ambiguous)
    return (
      <Alert color="orange">
        Several videos would share a subtitle filename. Rename them and rescan
        before adding subtitles.
      </Alert>
    );
  const preview = request.data?.preview ?? (id != null && job.data?.preview);
  if (preview)
    return (
      <Output preview={preview} item={item} onSaved={onSaved} back={back} />
    );
  if (id != null) {
    if (job.isError)
      return (
        <Alert color="red" title="Could not check the job">
          {job.error.message}
          <Group mt="xs">
            <Button
              variant="light"
              loading={job.isFetching}
              onClick={() => void job.refetch()}
            >
              Check again
            </Button>
            <Button variant="default" onClick={back}>
              Back to actions
            </Button>
          </Group>
        </Alert>
      );
    if (job.data && !["pending", "running"].includes(job.data.status))
      return (
        <Alert
          color="orange"
          title={
            job.data.status === "canceled"
              ? "Job canceled"
              : "No preview was created"
          }
        >
          Check Jobs Manager for details before retrying.
          <Group mt="xs">
            <Button variant="light" onClick={back}>
              Back to actions
            </Button>
          </Group>
        </Alert>
      );
    const { progress = 0, total = 0 } = job.data ?? {};
    return (
      <Stack gap="xs" role="status">
        <Text size="sm">
          Preparing subtitle… {total > 0 && `${progress} of ${total}`}
        </Text>
        <Progress animated value={total ? (progress * 100) / total : 100} />
        <Text size="xs" c="dimmed">
          Reopen this video in the same tab to check progress. Nothing will be
          saved automatically.
        </Text>
      </Stack>
    );
  }

  const busy = request.isPending;
  const results = request.data?.results;
  return (
    <Tabs
      value={tab}
      onChange={(v) => v && v !== tab && changeTab(v as keyof typeof labels)}
    >
      <Tabs.List grow style={{ flexWrap: "nowrap", overflowX: "auto" }}>
        {Object.entries(labels).map(([key, label]) => (
          <Tabs.Tab
            key={key}
            value={key}
            disabled={busy}
            px={{ base: 3, xs: "xs" }}
            fz={{ base: "xs", xs: "sm" }}
          >
            {label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      <Tabs.Panel value={tab} pt="sm">
        <Stack gap="sm">
          {tab === "search" || tab === "upload" ? (
            <>
              <Group align="end" gap="sm">
                <Select
                  searchable
                  allowDeselect={false}
                  label={
                    tab === "search" ? "Find subtitles in" : "File language"
                  }
                  flex="1 1 160px"
                  disabled={busy}
                  data={languages}
                  value={target}
                  onChange={(v) => {
                    if (v) setTarget(v);
                    request.reset();
                  }}
                />
                {tab === "search" && (
                  <Select
                    label="Search as"
                    allowDeselect={false}
                    data={[
                      { value: "movie", label: "Movie" },
                      { value: "episode", label: "Episode" },
                    ]}
                    value={kind}
                    disabled={busy}
                    flex="1 1 120px"
                    onChange={(v) => {
                      if (v === "movie" || v === "episode") setKind(v);
                      request.reset();
                    }}
                  />
                )}
              </Group>
              {tab === "upload" ? (
                <>
                  <FileInput
                    label="Subtitle file"
                    placeholder="Choose a file"
                    clearable
                    accept={formats.join(",")}
                    value={file}
                    onChange={(v) => {
                      setFile(v);
                      request.reset();
                    }}
                    disabled={busy}
                    description="SRT, ASS, SSA or VTT · up to 10 MiB"
                  />
                  <Group>
                    <Checkbox
                      label="Forced"
                      disabled={busy}
                      checked={forced}
                      onChange={(e) => setForced(e.currentTarget.checked)}
                    />
                    <Checkbox
                      label="SDH"
                      disabled={busy}
                      checked={hi}
                      onChange={(e) => setHi(e.currentTarget.checked)}
                    />
                  </Group>
                  <Button
                    loading={busy}
                    disabled={!file}
                    onClick={() =>
                      file &&
                      request.mutate({
                        action: "upload",
                        file,
                        language: target,
                        hi,
                        forced,
                      })
                    }
                  >
                    Preview upload
                  </Button>
                </>
              ) : noProviders ? (
                <Alert title="Set up a download source">
                  <Anchor
                    href={Environment.baseUrl + "/settings/providers/subtitles"}
                  >
                    Choose providers
                  </Anchor>{" "}
                  or use Upload or Translate.
                </Alert>
              ) : (
                <>
                  <Button
                    loading={busy}
                    onClick={() =>
                      request.mutate({
                        action: "search",
                        language: target,
                        kind,
                      })
                    }
                  >
                    Search providers
                  </Button>
                  {results?.length === 0 && (
                    <Alert title="No subtitles found">
                      Try another language or use your own subtitles.
                      <Group mt="xs">
                        <Button
                          variant="light"
                          onClick={() => changeTab("translate")}
                        >
                          Translate a track
                        </Button>
                        <Button
                          variant="default"
                          onClick={() => changeTab("upload")}
                        >
                          Upload a file
                        </Button>
                      </Group>
                    </Alert>
                  )}
                  {results?.map((row) => (
                    <Paper withBorder p="sm" key={row.token}>
                      <Group gap="xs">
                        <Stack
                          gap={2}
                          flex="1 1 180px"
                          style={{ overflowWrap: "anywhere" }}
                        >
                          <Text size="sm" fw={600}>
                            {[
                              row.provider,
                              row.score != null && `${row.score}%`,
                              row.forced && "Forced",
                              row.hi && "SDH",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {row.release}
                          </Text>
                        </Stack>
                        <Button
                          size="xs"
                          variant="light"
                          onClick={() =>
                            request.mutate({
                              action: "download",
                              language: target,
                              token: row.token,
                            })
                          }
                        >
                          Download preview
                        </Button>
                      </Group>
                    </Paper>
                  ))}
                </>
              )}
            </>
          ) : (
            <TrackTool
              key={tab}
              tool={tab}
              item={item}
              languages={languages}
              language={target}
              busy={busy}
              run={request.mutate}
              changeTab={changeTab}
            />
          )}
          {request.isError && (
            <Alert color="red">{request.error.message}</Alert>
          )}
        </Stack>
      </Tabs.Panel>
    </Tabs>
  );
};

export default SubtitleActions;
