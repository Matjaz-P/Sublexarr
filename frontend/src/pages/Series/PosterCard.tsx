import { FunctionComponent } from "react";
import { Group, Progress, Text, Tooltip } from "@mantine/core";
import { faBookmark as farBookmark } from "@fortawesome/free-regular-svg-icons";
import {
  faBookmark,
  faPlay,
  faStop,
  faWrench,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Action } from "@/components";
import { PosterCard, PosterCardSelection } from "@/components/cards";

interface Props {
  item: Item.Series;
  onEdit: () => void;
  selection?: PosterCardSelection;
}

const SeriesPosterCard: FunctionComponent<Props> = ({
  item,
  onEdit,
  selection,
}) => {
  const {
    title,
    year,
    poster,
    monitored,
    ended,
    profileId,
    episodeFileCount,
    episodeMissingCount,
    sonarrSeriesId,
  } = item;

  const label = !profileId
    ? "No profile"
    : episodeFileCount === 0
      ? "No episodes"
      : `${episodeMissingCount} wanted · ${episodeFileCount} episodes`;

  const value =
    episodeFileCount === 0 || !profileId
      ? 0
      : (1.0 - episodeMissingCount / episodeFileCount) * 100.0;

  return (
    <PosterCard
      title={title}
      year={year}
      poster={poster}
      fanart={item.fanart}
      to={`/series/${sonarrSeriesId}`}
      header={
        <Group gap="xs" wrap="nowrap">
          <Tooltip label={monitored ? "Monitored" : "Unmonitored"}>
            <FontAwesomeIcon
              icon={monitored ? faBookmark : farBookmark}
            ></FontAwesomeIcon>
          </Tooltip>
          <Tooltip label={ended ? "Ended" : "Continuing"}>
            <FontAwesomeIcon icon={ended ? faStop : faPlay}></FontAwesomeIcon>
          </Tooltip>
        </Group>
      }
      actions={
        selection ? undefined : (
          <Action
            label="Edit Series"
            icon={faWrench}
            size="sm"
            variant="filled"
            onClick={onEdit}
          ></Action>
        )
      }
      selection={selection}
    >
      <Text size="xs" fw={600}>
        {label}
      </Text>
      {profileId && episodeFileCount > 0 ? (
        <Progress
          aria-label="Episodes with no outstanding requests"
          value={value}
          color={episodeMissingCount === 0 ? "brand" : "warning"}
          size={4}
          radius={0}
          mt={4}
        />
      ) : null}
    </PosterCard>
  );
};

export default SeriesPosterCard;
