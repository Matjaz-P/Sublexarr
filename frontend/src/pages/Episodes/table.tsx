import React, { forwardRef, useCallback, useEffect, useMemo } from "react";
import { Button, Group, Stack, Switch, Text, Tooltip } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { faBookmark as farBookmark } from "@fortawesome/free-regular-svg-icons";
import {
  faBookmark,
  faHistory,
  faMagnifyingGlass,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useDownloadEpisodeSubtitles, useEpisodesProvider } from "@/apis/hooks";
import { Action, GroupTable } from "@/components";
import { AudioList } from "@/components/bazarr";
import { InspectTracks } from "@/components/InspectTracks";
import { EpisodeHistoryModal } from "@/components/modals";
import { EpisodeSearchModal } from "@/components/modals/ManualSearchModal";
import {
  AppColumnDef as ColumnDef,
  AppTable as TableInstance,
} from "@/components/tables/features";
import TextPopover from "@/components/TextPopover";
import { useModals } from "@/modules/modals";
import { EpisodeSubtitles } from "./components";

interface Props {
  episodes: Item.Episode[] | null;
  disabled?: boolean;
  series?: Item.Series;
  profile?: Language.Profile;
  onAllRowsExpandedChanged: (isAllRowsExpanded: boolean) => void;
}

const EpisodeTitle = ({ episode }: { episode: Item.Episode }) => (
  <Stack gap={4}>
    <Group gap="xs" wrap="nowrap">
      <Tooltip
        label={
          episode.monitored ? "Monitored in Sonarr" : "Unmonitored in Sonarr"
        }
      >
        <FontAwesomeIcon icon={episode.monitored ? faBookmark : farBookmark} />
      </Tooltip>
      <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>
        E{episode.episode}
      </Text>
      <TextPopover text={episode.sceneName}>
        <Text className="table-primary" style={{ overflowWrap: "anywhere" }}>
          {episode.title}
        </Text>
      </TextPopover>
    </Group>
    {!!episode.audioLanguage?.length && (
      <Group gap={6}>
        <Text size="xs" c="dimmed">
          Audio
        </Text>
        <AudioList audios={episode.audioLanguage} />
      </Group>
    )}
  </Stack>
);

const Table = forwardRef<TableInstance<Item.Episode> | null, Props>(
  ({ episodes, series, profile, disabled, onAllRowsExpandedChanged }, ref) => {
    const tableRef =
      ref as React.MutableRefObject<TableInstance<Item.Episode> | null>;

    const { mutateAsync } = useDownloadEpisodeSubtitles();

    const modals = useModals();

    const download = useCallback(
      (item: Item.Episode, result: SearchResultType) => {
        const {
          language,
          hearingImpaired: hi,
          forced,
          provider,
          subtitle,
          originalFormat,
        } = result;
        const { sonarrSeriesId: seriesId, sonarrEpisodeId: episodeId } = item;

        return mutateAsync({
          seriesId,
          episodeId,
          form: {
            language,
            hi,
            forced,
            provider,
            subtitle,
            originalFormat,
          },
        });
      },
      [mutateAsync],
    );

    const openSubtitles = useCallback(
      (
        item: Item.Episode,
        initialLanguage?: string,
        startWithSearch = false,
      ) => {
        modals.openContextModal(EpisodeSearchModal, {
          item,
          series,
          profile,
          initialLanguage,
          startWithSearch,
          download,
          query: useEpisodesProvider,
        });
      },
      [modals, series, profile, download],
    );

    const compact = useMediaQuery("(max-width: 62em)");
    const [showAll, setShowAll] = React.useState(false);
    const hasHidden = episodes?.some(
      (episode) => !!episode.hiddenSubtitles?.length,
    );
    const [wantedOnly, setWantedOnly] = React.useState(false);
    const wanted = useMemo(
      () =>
        episodes?.filter((episode) => episode.missingSubtitles.length > 0) ??
        [],
      [episodes],
    );
    const filterActive = wantedOnly && wanted.length > 0;
    const visible = filterActive ? wanted : episodes;
    const hasProfile = !!series?.profileId;
    const columns = useMemo<ColumnDef<Item.Episode>[]>(() => {
      const status = (episode: Item.Episode) => (
        <EpisodeSubtitles
          key={episode.sonarrEpisodeId}
          episode={episode}
          onSearch={openSubtitles}
          disabled={disabled}
          hasProfile={hasProfile}
          showAll={showAll}
        />
      );
      const actions = (episode: Item.Episode) => (
        <Group gap="xs" wrap="nowrap">
          <Button
            size="compact-sm"
            variant="light"
            leftSection={<FontAwesomeIcon icon={faMagnifyingGlass} />}
            disabled={disabled}
            onClick={() => openSubtitles(episode, undefined, true)}
          >
            Manual search
          </Button>
          <InspectTracks type="episode" id={episode.sonarrEpisodeId} />
          <Action
            label="History"
            disabled={disabled}
            icon={faHistory}
            onClick={() =>
              modals.openContextModal(
                EpisodeHistoryModal,
                { episode },
                { title: "History - " + episode.title },
              )
            }
          />
        </Group>
      );
      const seasonColumn: ColumnDef<Item.Episode> = {
        header: "",
        accessorKey: "season",
        cell: ({ row }) => {
          const count = row.subRows.filter(
            (child) => child.original.missingSubtitles.length > 0,
          ).length;
          return (
            <Text span fw={600}>
              Season {row.original.season}
              <Text span size="sm" c="dimmed">
                {" "}
                · {row.subRows.length}{" "}
                {row.subRows.length === 1 ? "episode" : "episodes"}
                {count ? " · Wanted on " + count : ""}
              </Text>
            </Text>
          );
        },
      };
      if (compact)
        return [
          seasonColumn,
          {
            header: "Episodes",
            accessorKey: "episode",
            cell: ({ row: { original } }) => (
              <Stack gap="sm" py="xs">
                <EpisodeTitle episode={original} />
                {status(original)}
                {actions(original)}
              </Stack>
            ),
          },
        ];
      return [
        seasonColumn,
        {
          header: "Episode",
          accessorKey: "episode",
          cell: ({ row }) => <EpisodeTitle episode={row.original} />,
        },
        {
          header: "Subtitles",
          accessorKey: "missingSubtitles",
          cell: ({ row }) => status(row.original),
        },
        { header: "Actions", cell: ({ row }) => actions(row.original) },
      ];
    }, [compact, disabled, hasProfile, modals, openSubtitles, showAll]);

    const maxSeason = useMemo(
      () =>
        episodes?.reduce<number>(
          (prev, curr) => Math.max(prev, curr.season),
          0,
        ) ?? 0,
      [episodes],
    );

    useEffect(() => {
      tableRef?.current?.setExpanded(
        filterActive ? true : { [`season:${maxSeason}`]: true },
      );
    }, [tableRef, maxSeason, filterActive]);

    return (
      <Stack gap="sm">
        <Group justify="space-between" px="sm">
          <Text size="sm">
            {profile
              ? "Profile · " + profile.name
              : hasProfile
                ? "Assigned profile"
                : "No profile assigned"}
            {hasProfile &&
              ` · Wanted on ${wanted.length} of ${episodes?.length ?? 0} ${episodes?.length === 1 ? "episode" : "episodes"}`}
          </Text>
          <Group>
            {hasHidden && (
              <Switch
                label="Show all tracks"
                checked={showAll}
                onChange={(event) => setShowAll(event.currentTarget.checked)}
              />
            )}
            <Switch
              label="Show wanted only"
              checked={filterActive}
              disabled={!wanted.length}
              onChange={(event) => setWantedOnly(event.currentTarget.checked)}
            />
          </Group>
        </Group>
        <GroupTable
          columns={columns}
          data={visible ?? []}
          instanceRef={tableRef}
          onAllRowsExpandedChanged={onAllRowsExpandedChanged}
          initialState={{
            sorting: [
              { id: "season", desc: true },
              { id: "episode", desc: true },
            ],
            grouping: ["season"],
          }}
          tableStyles={{ emptyText: "No Episode Found For This Series" }}
        ></GroupTable>
      </Stack>
    );
  },
);

export default Table;
