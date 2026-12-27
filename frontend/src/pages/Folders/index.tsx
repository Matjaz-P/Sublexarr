import { useState } from "react";
import { useSearchParams } from "react-router";
import {
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Code,
  Group,
  Loader,
  Paper,
  Progress,
  Select,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { useDocumentTitle, useLocalStorage } from "@mantine/hooks";
import { faFolderOpen } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useInstanceName } from "@/apis/hooks/site";
import {
  collectionApi,
  FolderLibrary,
  FolderOptions,
  ScanOptions,
} from "@/apis/raw/collection";
import LibraryEditor from "./LibraryEditor";
import Results from "./Results";
import { schedules } from "./schedules";

interface ScannerProps {
  options: FolderOptions;
  library?: FolderLibrary;
  selectLibrary: (id: string, failed?: boolean) => void;
  reload: () => Promise<unknown>;
}

const FolderScanner = ({
  options,
  library,
  selectLibrary,
  reload,
}: ScannerProps) => {
  const [editor, setEditor] = useState<"add" | "edit" | null>(null);
  const id = library?.id;
  const [last, remember] = useLocalStorage<ScanOptions>({
    key: "folder-scan-options",
    getInitialValueInEffect: false,
  });
  const [folder, setFolder] = useState(last?.folder ?? "");
  const [recursive, setRecursive] = useState(last?.recursive ?? true);
  const [embedded, setEmbedded] = useState(
    options.canProbe && (last?.embedded ?? true),
  );
  const [editing, setEditing] = useState(false);
  const status = useQuery({
    queryKey: id ? ["folder-scan", id] : ["folder-scan"],
    queryFn: () => collectionApi.status(id),
    refetchInterval: (query) =>
      query.state.data?.status === "scanning"
        ? 1000
        : library?.hours
          ? 60000
          : false,
    refetchOnMount: "always",
  });
  const scan = status.data;
  const start = useMutation({
    mutationFn: (input: ScanOptions) =>
      id ? collectionApi.rescan(id) : collectionApi.start(input),
    onSuccess: (_, input) => {
      if (!id) remember(input);
      setEditing(false);
    },
    onSettled: async () => {
      await status.refetch();
    },
  });
  const stop = useMutation({
    mutationFn: (scanId: string) => collectionApi.stop(scanId, id),
    onSettled: async () => {
      await status.refetch();
    },
  });
  const busy = scan?.status === "scanning" || start.isPending;
  return (
    <>
      <Group gap="sm" align="end">
        <Select
          aria-label="Library"
          allowDeselect={false}
          w={260}
          data={[
            { value: "quick", label: "Quick scan" },
            ...(options.libraries ?? []).map((l) => ({
              value: l.id,
              label: l.name,
            })),
          ]}
          value={id ?? "quick"}
          onChange={(v) => v && selectLibrary(v === "quick" ? "" : v)}
        />
        {library && (
          <Button
            variant="default"
            disabled={busy}
            onClick={() => setEditor("edit")}
          >
            Edit library
          </Button>
        )}
        <Button variant="light" onClick={() => setEditor("add")}>
          Add library
        </Button>
        {library &&
          (scan?.status === "scanning" ? (
            <Button
              ml="auto"
              variant="light"
              color="red"
              loading={stop.isPending}
              onClick={() => stop.mutate(scan.id)}
            >
              Stop scan
            </Button>
          ) : (
            <Button
              ml="auto"
              loading={start.isPending}
              onClick={() => start.mutate(library)}
            >
              Rescan
            </Button>
          ))}
      </Group>
      {editor && (
        <LibraryEditor
          library={editor === "edit" ? library : undefined}
          options={options}
          initial={
            editor === "edit" && library
              ? library
              : !library && scan?.status === "complete" && !editing
                ? scan
                : { folder: id ? "" : folder, embedded, recursive }
          }
          onClose={() => setEditor(null)}
          onChange={async (key) => {
            const failed = key
              ? await collectionApi.rescan(key).then(
                  () => false,
                  () => true,
                )
              : false;
            await reload();
            if (key === id) await status.refetch();
            setEditor(null);
            selectLibrary(key, failed);
          }}
        />
      )}
      {library ? (
        <Stack gap={4}>
          <Text size="sm" c="dimmed" style={{ overflowWrap: "anywhere" }}>
            {library.folder || options.root} ·{" "}
            {schedules.find((s) => s.value === String(library.hours))?.label}
            {scan?.status === "complete" && scan.completed
              ? " · Last scanned " + new Date(scan.completed).toLocaleString()
              : ""}
          </Text>
          {scan?.status === "idle" && (
            <Text size="sm">
              Rescan to refresh this library after a restart.
            </Text>
          )}
        </Stack>
      ) : scan?.status === "complete" && !editing && scan.items.length > 0 ? (
        <Group gap="xs">
          <Button
            size="xs"
            variant="default"
            leftSection={<FontAwesomeIcon icon={faFolderOpen} />}
            onClick={() => {
              setFolder(scan.folder);
              setEmbedded(scan.embedded);
              setRecursive(scan.recursive);
              setEditing(true);
            }}
          >
            Change folder
          </Button>
          <Button
            size="xs"
            variant="light"
            loading={start.isPending}
            onClick={() =>
              start.mutate({
                folder: scan.folder,
                recursive: scan.recursive,
                embedded: scan.embedded,
              })
            }
          >
            Rescan
          </Button>
        </Group>
      ) : (
        <Paper withBorder p="md" radius="sm">
          <Stack gap="sm">
            <Group align="end" gap="sm">
              <Autocomplete
                label="Subfolder"
                description={
                  <>
                    Media folder <Code>{options.root}</Code>
                  </>
                }
                placeholder="All folders"
                data={options.folders}
                value={folder}
                onChange={setFolder}
                disabled={busy}
                clearable
                limit={50}
                styles={{ description: { overflowWrap: "anywhere" } }}
                flex="1 1 260px"
                leftSection={<FontAwesomeIcon icon={faFolderOpen} />}
              />
              {editing &&
                scan?.status === "complete" &&
                scan.items.length > 0 && (
                  <Button
                    variant="default"
                    disabled={busy}
                    onClick={() => setEditing(false)}
                  >
                    Cancel
                  </Button>
                )}
              {scan?.status === "scanning" ? (
                <Button
                  variant="light"
                  color="red"
                  loading={stop.isPending}
                  onClick={() => stop.mutate(scan.id)}
                >
                  Stop scan
                </Button>
              ) : (
                <Button
                  disabled={!scan || status.isError}
                  loading={start.isPending}
                  onClick={() => start.mutate({ folder, recursive, embedded })}
                >
                  Scan folder
                </Button>
              )}
            </Group>
            <Group>
              <Checkbox
                label="Include subfolders"
                checked={recursive}
                disabled={busy}
                onChange={(event) => setRecursive(event.currentTarget.checked)}
              />
              <Checkbox
                label="Check embedded subtitles"
                checked={embedded}
                disabled={!options.canProbe || busy}
                onChange={(event) => setEmbedded(event.currentTarget.checked)}
              />
            </Group>
            {!options.canProbe && (
              <Text size="sm" c="dimmed">
                Install PyAV on the server to check embedded subtitles.
              </Text>
            )}
          </Stack>
        </Paper>
      )}
      {status.isError && (
        <Alert color="red">
          Could not load folder status. Reload to reconnect.
        </Alert>
      )}
      {stop.isError && (
        <Alert color="red">Unable to stop this scan. Try again.</Alert>
      )}
      {start.isError && <Alert color="red">{start.error.message}</Alert>}
      {scan?.status === "error" && <Alert color="red">{scan.message}</Alert>}
      {scan?.status === "cancelled" && (
        <Text role="status">Scan stopped. Your files are unchanged.</Text>
      )}
      {scan?.status === "scanning" && (
        <Stack gap="xs" role="status">
          <Text size="sm">
            {scan.total
              ? `Checking ${scan.checked} of ${scan.total} videos`
              : "Finding videos…"}
          </Text>
          <Progress
            animated
            value={scan.total ? (scan.checked / scan.total) * 100 : 100}
          />
        </Stack>
      )}
      {scan?.status === "complete" && (
        <Results
          key={scan.id}
          scan={scan}
          libraryId={id}
          languages={options.languages}
          onSaved={() => void status.refetch()}
        />
      )}
    </>
  );
};

const Folders = () => {
  const instance = useInstanceName();
  const [params, setParams] = useSearchParams();
  const [last, remember] = useLocalStorage<string>({
    key: "folder-library",
    defaultValue: "",
    getInitialValueInEffect: false,
  });
  useDocumentTitle(`Folders · ${instance ?? "Sublexarr"}`);
  const options = useQuery({
    queryKey: ["folder-options"],
    queryFn: collectionApi.options,
  });
  const library = options.data?.libraries?.find(
    (l) => l.id === (params.get("library") ?? last),
  );
  const [failedScan, setFailedScan] = useState<string>();
  const selectLibrary = (id: string, failed = false) => {
    setFailedScan(failed ? id : undefined);
    remember(id);
    setParams(id ? { library: id } : {});
  };
  return (
    <Stack p="md" gap="md">
      <div>
        <Title order={1} size="h3">
          Folders
        </Title>
        <Text size="sm" c="dimmed">
          Check a local or mounted NAS library for missing subtitles. Scans are
          read-only and use no external services.
        </Text>
      </div>
      {failedScan && failedScan === library?.id && (
        <Alert
          color="yellow"
          withCloseButton
          onClose={() => setFailedScan(undefined)}
        >
          Library saved. Check the mount and profile, then click Rescan.
        </Alert>
      )}
      {options.isLoading && <Loader />}
      {options.isError && (
        <Alert color="red">Unable to load folder options.</Alert>
      )}
      {options.data &&
        (options.data.available ? (
          <FolderScanner
            key={library?.id ?? "quick"}
            options={options.data}
            library={library}
            selectLibrary={selectLibrary}
            reload={options.refetch}
          />
        ) : (
          <Alert color="yellow" title="Media folder unavailable">
            Sublexarr needs read access to <Code>{options.data.root}</Code>. In
            Docker Compose, set <Code>MEDIA_DIR</Code> to your collection and
            recreate the container. For a native server, set{" "}
            <Code>SUBLEXARR_MEDIA_ROOT</Code> and restart.
            <Button
              mt="sm"
              display="block"
              variant="default"
              onClick={() => void options.refetch()}
            >
              Check again
            </Button>
          </Alert>
        ))}
    </Stack>
  );
};
export default Folders;
