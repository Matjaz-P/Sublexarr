import { FunctionComponent } from "react";
import { Badge, Group, Stack, Text, Tooltip } from "@mantine/core";
import { faBookmark as farBookmark } from "@fortawesome/free-regular-svg-icons";
import {
  faBookmark,
  faCheck,
  faWrench,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Action } from "@/components";
import Language from "@/components/bazarr/Language";
import { PosterCard, PosterCardSelection } from "@/components/cards";
import { BuildKey } from "@/utilities";

const MAX_VISIBLE_BADGES = 2;

interface Props {
  item: Item.Movie;
  onEdit: () => void;
  selection?: PosterCardSelection;
}

const MoviePosterCard: FunctionComponent<Props> = ({
  item,
  onEdit,
  selection,
}) => {
  const { title, year, poster, monitored, missingSubtitles, radarrId } = item;

  const visible = missingSubtitles.slice(0, MAX_VISIBLE_BADGES);
  const hidden = missingSubtitles.slice(MAX_VISIBLE_BADGES);

  return (
    <PosterCard
      title={title}
      year={year}
      poster={poster}
      fanart={item.fanart}
      to={`/movies/${radarrId}`}
      header={
        <Tooltip
          label={monitored ? "Monitored in Radarr" : "Unmonitored in Radarr"}
        >
          <FontAwesomeIcon
            icon={monitored ? faBookmark : farBookmark}
          ></FontAwesomeIcon>
        </Tooltip>
      }
      actions={
        selection ? undefined : (
          <Action
            label="Edit Movie"
            icon={faWrench}
            size="sm"
            variant="filled"
            onClick={onEdit}
          ></Action>
        )
      }
      selection={selection}
    >
      {missingSubtitles.length > 0 ? (
        <Group gap={4} justify="center">
          <Text size="xs" fw={600}>
            Missing
          </Text>
          {visible.map((v) => (
            <Badge
              size="xs"
              bg="warning.3"
              c="dark.9"
              key={BuildKey(v.code2, v.hi, v.forced)}
            >
              <Language.Text value={v}></Language.Text>
            </Badge>
          ))}
          {hidden.length > 0 && (
            <Tooltip
              label={
                <Stack gap={2}>
                  {hidden.map((v) => (
                    <Language.Text
                      key={BuildKey(v.code2, v.hi, v.forced)}
                      value={v}
                    ></Language.Text>
                  ))}
                </Stack>
              }
            >
              <Badge size="xs" bg="warning.3" c="dark.9">
                +{hidden.length}
              </Badge>
            </Tooltip>
          )}
        </Group>
      ) : item.profileId ? (
        <Group gap={5} justify="center">
          <FontAwesomeIcon
            icon={faCheck}
            size="xs"
            color="var(--mantine-color-brand-3)"
          />
          <Text size="xs" fw={600}>
            Complete
          </Text>
        </Group>
      ) : (
        <Text size="xs">No profile</Text>
      )}
    </PosterCard>
  );
};

export default MoviePosterCard;
