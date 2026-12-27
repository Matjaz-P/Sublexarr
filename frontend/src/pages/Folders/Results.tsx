import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  Alert,
  Anchor,
  Badge,
  Divider,
  Group,
  Modal,
  Pagination,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
} from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { useSystemSettings } from "@/apis/hooks";
import { FolderItem, ScanState } from "@/apis/raw/collection";
import { PosterGrid } from "@/components";
import { PosterCard } from "@/components/cards";
import { LibraryViewToggle } from "@/pages/views/LibraryViewToggle";
import { Environment } from "@/utilities";
import { useResetOnChange } from "@/utilities/resetOnChange";
import { ViewMode } from "@/utilities/viewMode";
import SubtitleActions from "./SubtitleActions";

type CompletedScan = Extract<ScanState, { status: "complete" }>;
interface Props {
  scan: CompletedScan;
  libraryId?: string;
  onSaved: () => void;
  languages: Record<string, string>;
}

const classify = (row: FolderItem, language: string): keyof typeof colors => {
  const tracks = [...row.sidecars, ...row.embedded];
  if (language === "profile" ? !row.wanted?.length : tracks.includes(language))
    return "Found";
  if (row.issue || tracks.includes("und")) return "Review";
  return "Missing";
};
const colors = { Found: "brand.2", Missing: "warning.3", Review: "gray.3" };
const pageSize = 48;

const title = (row: FolderItem) => {
  const num = (value?: number) => String(value ?? 0).padStart(2, "0");
  if (row.kind === "episode")
    return row.title + " · S" + num(row.season) + "E" + num(row.episode);
  return row.year ? row.title + " (" + row.year + ")" : row.title;
};

const Results = ({ scan, languages, libraryId, onSaved }: Props) => {
  const { data } = useSystemSettings();
  const [preferred, setPreferred] = useLocalStorage<string>({
    key: "folder-language",
    getInitialValueInEffect: false,
  });
  const target = preferred || data?.translator?.preferred_target || "sl";
  const fallback = languages[target] ? target : languages.sl ? "sl" : "en";
  const [override, setOverride] = useState<string>();
  const language = scan.profileId ? (override ?? "profile") : fallback;
  const choices = useMemo(
    () =>
      Object.entries(languages)
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [languages],
  );
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  useResetOnChange(JSON.stringify([language, filter, query]), () => setPage(1));
  const [savedView, setView] = useLocalStorage<ViewMode>({
    key: "folder-view-mode",
    getInitialValueInEffect: false,
  });
  const view =
    savedView ?? (scan.items.some((item) => item.poster) ? "poster" : "table");
  const [params, setParams] = useSearchParams();
  const itemIndex = params.get("item");
  const selected =
    params.get("scan") === scan.id && itemIndex !== null
      ? scan.items[Number(itemIndex)]
      : undefined;
  const label = (code: string) => {
    const [lang, flag] = code.split(":");
    const text =
      languages[lang] ?? (lang === "und" ? "Unknown language" : lang);
    return flag ? text + (flag === "hi" ? " SDH" : " forced") : text;
  };
  const labels = (codes: string[]) => codes.map(label).join(", ") || "None";
  const results = useMemo(() => {
    const term = query.toLowerCase().trim();
    return scan.items
      .map((row, index) => ({ row, index, state: classify(row, language) }))
      .filter(
        ({ row, state }) =>
          (filter === "All" || state === filter) &&
          (row.path + " " + title(row)).toLowerCase().includes(term),
      );
  }, [scan, language, query, filter]);
  const visible = results.slice((page - 1) * pageSize, page * pageSize);
  const detailsLink = (index: number) =>
    "?" +
    new URLSearchParams({
      ...(libraryId && { library: libraryId }),
      scan: scan.id,
      item: String(index),
    }).toString();
  if (!scan.items.length && !scan.warnings)
    return (
      <Text role="status">
        No videos found. Check your folder and subfolder settings.
      </Text>
    );
  return (
    <Stack gap="sm">
      {scan.warnings > 0 && (
        <Alert color="yellow">
          Scan incomplete. Could not read {scan.warnings} files or folders.
          Check permissions.
        </Alert>
      )}
      <Group justify="space-between">
        <Text fw={600} role="status" style={{ overflowWrap: "anywhere" }}>
          {scan.folder || "Media folder"} · {results.length} of{" "}
          {scan.items.length} videos
        </Text>
        <LibraryViewToggle viewMode={view} onViewModeChange={setView} />
      </Group>
      <Group gap="sm">
        <TextInput
          aria-label="Search videos"
          placeholder="Search videos"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          flex="1 1 200px"
        />
        <Select
          aria-label="Subtitle language"
          searchable
          allowDeselect={false}
          value={language}
          data={
            scan.profileId
              ? [
                  {
                    value: "profile",
                    label: scan.profileName
                      ? "Profile · " + scan.profileName
                      : "Library profile",
                  },
                  ...choices,
                ]
              : choices
          }
          onChange={(v) => {
            if (v) {
              if (scan.profileId) setOverride(v);
              else setPreferred(v);
            }
          }}
          flex="1 1 160px"
          maw={{ sm: 260 }}
        />
        <SegmentedControl
          aria-label="Subtitle status"
          size="xs"
          data={["All", "Missing", "Found", "Review"]}
          value={filter}
          onChange={setFilter}
        />
      </Group>
      <Text size="xs" c="dimmed">
        {scan.embedded
          ? "External files and embedded tracks"
          : "External files only"}{" "}
        ·{" "}
        {language === "profile"
          ? "Checking your profile requirements."
          : "Checking for full dialogue."}{" "}
        Open a video to manage its subtitles.
      </Text>
      {visible.length === 0 ? (
        <Text ta="center" p="lg">
          No matching videos.
        </Text>
      ) : view === "poster" ? (
        <PosterGrid
          data={visible}
          renderPoster={({ row, index, state }) => (
            <PosterCard
              key={row.path}
              title={title(row)}
              to={detailsLink(index)}
              poster={
                row.poster
                  ? `${Environment.baseUrl}/images/collection/${scan.id}/${index}`
                  : null
              }
            >
              <Badge bg={colors[state]} c="dark.9" size="sm">
                {state} ·{" "}
                {language === "profile" && row.wanted?.length
                  ? row.wanted.length + " wanted"
                  : language}
              </Badge>
            </PosterCard>
          )}
        />
      ) : (
        <Table striped highlightOnHover layout="fixed">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Video</Table.Th>
              <Table.Th w={110}>{language.toUpperCase()}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {visible.map(({ row, index, state }) => (
              <Table.Tr key={row.path}>
                <Table.Td style={{ overflowWrap: "anywhere" }}>
                  <Anchor component={Link} to={detailsLink(index)}>
                    {title(row)}
                  </Anchor>
                  <Text size="xs" c="dimmed">
                    {row.path}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {labels([...new Set([...row.sidecars, ...row.embedded])])}
                  </Text>
                  {row.wanted && row.wanted.length > 0 && (
                    <Text size="xs" c="yellow">
                      Wanted · {labels(row.wanted)}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  <Badge bg={colors[state]} c="dark.9">
                    {state}
                  </Badge>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {results.length > pageSize && (
        <Pagination
          mx="auto"
          size="sm"
          siblings={0}
          value={page}
          total={Math.ceil(results.length / pageSize)}
          onChange={setPage}
        />
      )}
      <Modal
        opened={!!selected}
        size="lg"
        onClose={() =>
          setParams(libraryId ? { library: libraryId } : {}, { replace: true })
        }
        title={selected ? title(selected) : "Subtitle details"}
        centered
      >
        {selected && (
          <Stack gap="sm">
            <Text fw={600} style={{ overflowWrap: "anywhere" }}>
              {selected.path}
            </Text>
            {selected.issue && <Alert color="yellow">{selected.issue}</Alert>}
            {selected.wanted && (
              <Text size="sm" fw={600}>
                Wanted by profile · {labels(selected.wanted)}
              </Text>
            )}
            {selected.tracks?.length ? (
              <Stack gap={4}>
                {selected.tracks.map((t, i) => (
                  <Group key={i} gap="xs">
                    <Badge
                      variant="light"
                      color={t.embedded ? "brand" : "gray"}
                    >
                      {t.embedded ? "Embedded" : "File"}
                    </Badge>
                    <Text size="sm">
                      {label(t.language)} · {t.format.toUpperCase()}
                      {t.hi ? " · SDH" : ""}
                      {t.forced ? " · Forced" : t.partial ? " · Partial" : ""}
                    </Text>
                    <Text
                      size="xs"
                      c="dimmed"
                      style={{ overflowWrap: "anywhere" }}
                    >
                      {t.name}
                    </Text>
                  </Group>
                ))}
              </Stack>
            ) : (
              <Text size="sm" c="dimmed">
                No subtitles found.
              </Text>
            )}
            {!scan.embedded && (
              <Text size="xs" c="dimmed">
                Embedded subtitles were not checked.
              </Text>
            )}
            {!selected.ambiguous && (
              <>
                <Divider />
                <SubtitleActions
                  key={scan.id + ":" + itemIndex + ":" + language}
                  scanId={scan.id}
                  index={Number(itemIndex)}
                  preferTranslation={scan.preferTranslation}
                  item={selected}
                  language={
                    language === "profile"
                      ? (selected.wanted
                          ?.map((c) => c.split(":")[0])
                          .find((c) => languages[c]) ?? fallback)
                      : language
                  }
                  languages={choices}
                  onSaved={onSaved}
                />
              </>
            )}
          </Stack>
        )}
      </Modal>
    </Stack>
  );
};
export default Results;
