import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Code,
  Collapse,
  Divider,
  Group,
  Select,
  Stack,
  Switch,
  Text,
} from "@mantine/core";
import {
  faCaretDown,
  faCloudDownloadAlt,
  faDownload,
  faInfoCircle,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { UseQueryResult } from "@tanstack/react-query";
import { isString } from "lodash";
import { useLanguages } from "@/apis/hooks";
import { Action } from "@/components";
import StateIcon from "@/components/StateIcon";
import { AppColumnDef as ColumnDef } from "@/components/tables/features";
import PageTable from "@/components/tables/PageTable";
import { withModal } from "@/modules/modals";
import { GetItemId } from "@/utilities";

const ReleaseInfoCell = React.memo(
  ({ releaseInfo }: { releaseInfo: string[] }) => {
    const [open, setOpen] = useState(false);

    const items = useMemo(
      () => releaseInfo.slice(1).map((v, idx) => <Text key={idx}>{v}</Text>),
      [releaseInfo],
    );

    if (releaseInfo.length === 0) {
      return <Text c="dimmed">Cannot get release info</Text>;
    }

    return (
      <Stack gap={0} onClick={() => setOpen((o) => !o)}>
        <Text className="table-primary" span>
          {releaseInfo[0]}
          {releaseInfo.length > 1 && (
            <FontAwesomeIcon
              icon={faCaretDown}
              rotation={open ? 180 : undefined}
            ></FontAwesomeIcon>
          )}
        </Text>
        <Collapse expanded={open}>
          <>{items}</>
        </Collapse>
      </Stack>
    );
  },
);

type SupportType = Item.Movie | Item.Episode;

interface Props<T extends SupportType> {
  download: (item: T, result: SearchResultType) => Promise<void>;
  query: (id?: number) => UseQueryResult<SearchResultType[] | undefined>;
  item: T;
}

export const ManualSearchView = <T extends SupportType>(props: Props<T>) => {
  const { download, query: useSearch, item } = props;

  const [searchStarted, setSearchStarted] = useState(false);

  const itemId = useMemo(() => GetItemId(item), [item]);

  // Manual provider requests must be triggered by the Search button, never by
  // a focus change or by changing a local result filter.
  const results = useSearch(itemId);
  const { data: languages } = useLanguages();
  const [language, setLanguage] = useState<string | null>(null);
  const [kind, setKind] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [pending, setPending] = useState<SearchResultType | null>(null);
  const [downloaded, setDownloaded] = useState<Set<SearchResultType>>(
    new Set(),
  );
  const [failed, setFailed] = useState(false);
  const haveResult = searchStarted && results.data !== undefined;
  const options = useMemo(
    () =>
      Array.from(new Set(results.data?.map((r) => r.language))).map((code) => ({
        label:
          languages?.find((l) => l.code2 === code)?.name ?? code.toUpperCase(),
        value: code,
      })),
    [results.data, languages],
  );
  const filtered = useMemo(
    () =>
      (results.data ?? []).filter((r) => {
        if (language && r.language !== language) return false;
        if (kind === "forced") return r.forced === "True";
        if (kind === "sdh") return r.hearingImpaired === "True";
        return (
          kind !== "standard" ||
          (r.forced !== "True" && r.hearingImpaired !== "True")
        );
      }),
    [results.data, language, kind],
  );

  const search = useCallback(() => {
    setSearchStarted(true);
    setLanguage(null);
    setKind(null);
    setFailed(false);
    setDownloaded(new Set());
    void results.refetch();
  }, [results]);

  const columns = useMemo<ColumnDef<SearchResultType>[]>(
    () => [
      {
        header: "Score",
        accessorKey: "score",
        cell: ({
          row: {
            original: { score },
          },
        }) => {
          return <Text className="table-no-wrap">{score}%</Text>;
        },
      },
      {
        header: "Language",
        accessorKey: "language",
        cell: ({
          row: {
            original: { language, hearingImpaired: hi, forced },
          },
        }) => {
          return (
            <Group gap={5} wrap="nowrap">
              <Text>
                {languages?.find((l) => l.code2 === language)?.name ??
                  language.toUpperCase()}
              </Text>
              {forced === "True" && (
                <Badge variant="light" size="sm">
                  Forced
                </Badge>
              )}
              {hi === "True" && (
                <Badge variant="light" size="sm" title="Hearing impaired">
                  SDH
                </Badge>
              )}
            </Group>
          );
        },
      },
      {
        header: "Provider",
        accessorKey: "provider",
        cell: ({
          row: {
            original: { provider, url },
          },
        }) => {
          const value = provider;

          if (url) {
            return (
              <Anchor
                className="table-no-wrap"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {value}
              </Anchor>
            );
          } else {
            return <Text>{value}</Text>;
          }
        },
      },
      {
        header: "Release",
        accessorKey: "releaseInfo",
        cell: ({
          row: {
            original: { releaseInfo },
          },
        }) => {
          return <ReleaseInfoCell releaseInfo={releaseInfo} />;
        },
      },
      {
        header: "Uploader",
        accessorKey: "uploader",
        cell: ({
          row: {
            original: { uploader },
          },
        }) => {
          return <Text className="table-no-wrap">{uploader ?? "-"}</Text>;
        },
      },
      {
        header: "Match",
        accessorKey: "matches",
        cell: (row) => {
          const { matches, dontMatches: dont } = row.row.original;
          return (
            <StateIcon
              matches={matches}
              dont={dont}
              isHistory={false}
            ></StateIcon>
          );
        },
      },
      {
        header: "Get",
        accessorKey: "subtitle",
        cell: ({ row }) => {
          const result = row.original;
          const isDownloaded = downloaded.has(result);
          return (
            <Action
              label={isDownloaded ? "Downloaded" : "Download"}
              icon={isDownloaded ? faCloudDownloadAlt : faDownload}
              color={isDownloaded ? "brand" : "secondary"}
              disabled={!item || pending !== null || isDownloaded}
              isLoading={pending === result}
              onClick={async () => {
                if (!item || pending || isDownloaded) return;
                setPending(result);
                setFailed(false);
                try {
                  await download(item, result);
                  setDownloaded((previous) => new Set(previous).add(result));
                } catch {
                  setFailed(true);
                } finally {
                  setPending(null);
                }
              }}
            ></Action>
          );
        },
      },
    ],
    [download, item, pending, downloaded, languages],
  );

  const visibleColumns = useMemo(
    () =>
      details
        ? columns
        : columns.filter(
            (c) => !["Uploader", "Match"].includes(String(c.header)),
          ),
    [details, columns],
  );

  const bSceneNameAvailable =
    isString(item.sceneName) && item.sceneName.length !== 0;

  const searchButtonText = useMemo(() => {
    if (results.isFetching) {
      return "Searching";
    }

    return searchStarted ? "Search Again" : "Search";
  }, [results.isFetching, searchStarted]);

  return (
    <Stack>
      <Alert
        title={item.title || "Media file"}
        color="secondary"
        icon={<FontAwesomeIcon icon={faInfoCircle}></FontAwesomeIcon>}
      >
        <Text size="sm">{item?.path}</Text>
        <Divider hidden={!bSceneNameAvailable} my="xs"></Divider>
        <Code hidden={!bSceneNameAvailable}>{item?.sceneName}</Code>
      </Alert>
      {results.isError && (
        <Alert color="danger">
          Search failed. Check the provider status and try again.
        </Alert>
      )}
      {failed && (
        <Alert color="danger">
          Download failed. Try again or choose another result.
        </Alert>
      )}
      {haveResult && !results.isFetching && !results.isError && (
        <>
          {!!results.data?.length && (
            <Group gap="sm">
              <Select
                aria-label="Filter by language"
                placeholder="All languages"
                data={options}
                value={language}
                onChange={setLanguage}
                clearable
              />
              <Select
                aria-label="Filter by subtitle type"
                placeholder="All types"
                value={kind}
                onChange={setKind}
                clearable
                data={[
                  { label: "Standard", value: "standard" },
                  { label: "Forced", value: "forced" },
                  { label: "Hearing impaired", value: "sdh" },
                ]}
              />
              <Switch
                label="Show match details"
                checked={details}
                onChange={(e) => setDetails(e.currentTarget.checked)}
              />
              <Text size="sm" c="dimmed" role="status">
                {filtered.length} of {results.data.length} results
              </Text>
            </Group>
          )}
          <PageTable
            key={JSON.stringify([language, kind])}
            autoScroll={false}
            tableStyles={{
              emptyText:
                language || kind
                  ? "No matching subtitles. Clear a filter to see more."
                  : "No results. Try another provider or translate an existing subtitle.",
              placeholder: 10,
            }}
            columns={visibleColumns}
            data={filtered}
          />
        </>
      )}
      <Divider></Divider>
      <Button
        disabled={pending !== null}
        loading={results.isFetching}
        fullWidth
        onClick={search}
      >
        {searchButtonText}
      </Button>
    </Stack>
  );
};

export const MovieSearchModal = withModal<Props<Item.Movie>>(
  ManualSearchView,
  "movie-manual-search",
  { title: "Search Subtitles", size: "calc(100vw - 4rem)" },
);
export const EpisodeSearchModal = withModal<Props<Item.Episode>>(
  ManualSearchView,
  "episode-manual-search",
  { title: "Search Subtitles", size: "calc(100vw - 4rem)" },
);
