import { useState } from "react";
import {
  Badge,
  Button,
  Divider,
  Group,
  Paper,
  Stack,
  Switch,
  Text,
  Title,
} from "@mantine/core";
import { faEllipsis, faSearch } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useMovieSubtitleModification } from "@/apis/hooks";
import { Action } from "@/components";
import { InspectTracks } from "@/components/InspectTracks";
import SubtitleToolsMenu from "@/components/SubtitleToolsMenu";
import { toPython } from "@/utilities";

interface Props {
  movie: Item.Movie | null;
  disabled?: boolean;
  onSearch: (language: string) => void;
  onManualSearch: () => void;
}

const trackName = (track: Subtitle) =>
  [track.name || track.code2, track.forced && "Forced", track.hi && "SDH"]
    .filter(Boolean)
    .join(" · ") || "Unknown language";

const MovieSubtitles = ({
  movie,
  disabled,
  onSearch,
  onManualSearch,
}: Props) => {
  const { remove } = useMovieSubtitleModification();
  const [revealedId, setRevealedId] = useState<number>();
  if (!movie) return null;
  const revealed = movie.radarrId === revealedId;
  const hidden = movie.hiddenSubtitles ?? [];
  const available = revealed
    ? [...movie.subtitles, ...hidden]
    : movie.subtitles;
  const missing = movie.missingSubtitles;

  return (
    <Paper withBorder p="md" mx="sm" mb="md">
      <Stack gap="md">
        <Group justify="space-between">
          <Title order={3}>Subtitles</Title>
          <Group gap="xs">
            <InspectTracks type="movie" id={movie.radarrId} />
            <Button
              size="xs"
              variant="light"
              leftSection={<FontAwesomeIcon icon={faSearch} />}
              disabled={disabled}
              onClick={onManualSearch}
            >
              Manual search
            </Button>
          </Group>
        </Group>
        <section aria-label="Wanted by profile">
          <Group gap="xs">
            <Text size="sm" fw={600}>
              Wanted by profile
            </Text>
            {missing.map((track, index) => (
              <Button
                key={index}
                size="compact-xs"
                color="orange"
                variant="light"
                disabled={disabled}
                aria-label={`Find ${trackName(track)} subtitles`}
                onClick={() => onSearch(track.code2)}
              >
                {trackName(track)}
              </Button>
            ))}
            {!missing.length && (
              <Text c="dimmed" size="sm">
                {movie.profileId == null
                  ? "No profile assigned. Use Manual search or assign a profile in Edit Movie."
                  : "None"}
              </Text>
            )}
          </Group>
        </section>
        <Divider />
        <section aria-label="Available subtitles">
          <Stack gap="sm">
            <Group justify="space-between" gap="sm">
              <Group gap="xs">
                <Title order={4}>Available</Title>
                <Text size="sm" c="dimmed">
                  {available.length}{" "}
                  {available.length === 1 ? "track" : "tracks"}
                </Text>
                {!revealed && !!hidden.length && (
                  <Text size="sm" c="dimmed">
                    {hidden.length} hidden by profile
                  </Text>
                )}
              </Group>
              {!!hidden.length && (
                <Switch
                  label="Show all tracks"
                  checked={revealed}
                  onChange={(event) =>
                    setRevealedId(
                      event.currentTarget.checked ? movie.radarrId : undefined,
                    )
                  }
                />
              )}
            </Group>
            {!available.length && !hidden.length && (
              <Text size="sm" c="dimmed">
                None detected. Inspect tracks or use Scan Disk to refresh the
                library.
              </Text>
            )}
            {available.map((track) => (
              <Group gap="sm" wrap="nowrap" key={track.id}>
                <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
                  <Group gap="xs">
                    <Text fw={500} size="sm">
                      {trackName(track)}
                    </Text>
                    <Badge tt="none" variant={track.path ? "filled" : "light"}>
                      {track.path ? "File" : "Embedded"}
                    </Badge>
                  </Group>
                  <Text
                    c="dimmed"
                    size="sm"
                    style={{ overflowWrap: "anywhere" }}
                  >
                    {track.path ||
                      (track.embeddedTrackId == null
                        ? "Inside the video"
                        : `Video track ${track.embeddedTrackId}`)}
                  </Text>
                </Stack>
                <SubtitleToolsMenu
                  selections={[
                    {
                      type: "movie",
                      id: movie.radarrId,
                      subtitlesId: track.id,
                      mediaTitle: movie.title,
                      path: track.path || null,
                      language: track.code2,
                      forced: toPython(track.forced),
                      hi: toPython(track.hi),
                    },
                  ]}
                  onAction={async (action) => {
                    if (action === "delete" && track.path) {
                      await remove.mutateAsync({
                        radarrId: movie.radarrId,
                        form: {
                          language: track.code2,
                          forced: track.forced,
                          hi: track.hi,
                          path: track.path,
                        },
                      });
                    }
                  }}
                >
                  <Action
                    disabled={disabled}
                    label={`Subtitle actions for ${trackName(track)}`}
                    icon={faEllipsis}
                  />
                </SubtitleToolsMenu>
              </Group>
            ))}
          </Stack>
        </section>
      </Stack>
    </Paper>
  );
};
export default MovieSubtitles;
