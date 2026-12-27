import { FunctionComponent, useMemo, useState } from "react";
import { Badge, Button, Group, Stack, Text } from "@mantine/core";
import { useEpisodeSubtitleModification } from "@/apis/hooks";
import Language from "@/components/bazarr/Language";
import SubtitleToolsMenu from "@/components/SubtitleToolsMenu";
import { toPython } from "@/utilities";

interface Props {
  seriesId: number;
  episodeId: number;
  mediaTitle?: string;
  missing?: boolean;
  onSearch?: VoidFunction;
  disabled?: boolean;
  subtitle: Subtitle;
}

export const Subtitle: FunctionComponent<Props> = ({
  seriesId,
  episodeId,
  mediaTitle,
  missing = false,
  onSearch,
  disabled,
  subtitle,
}) => {
  const { remove } = useEpisodeSubtitleModification();

  const [opened, setOpen] = useState(false);

  const isEmbedded = subtitle.path === null;

  const selections = useMemo<FormType.ModifySubtitle[]>(() => {
    const list: FormType.ModifySubtitle[] = [];

    if (!missing) {
      list.push({
        id: episodeId,
        subtitlesId: subtitle.id,
        type: "episode",
        language: subtitle.code2,
        path: subtitle.path ?? null,
        mediaTitle,
        forced: toPython(subtitle.forced),
        hi: toPython(subtitle.hi),
      });
    }

    return list;
  }, [
    episodeId,
    missing,
    subtitle.id,
    subtitle.code2,
    subtitle.path,
    subtitle.forced,
    subtitle.hi,
    mediaTitle,
  ]);

  if (missing)
    return (
      <Button
        type="button"
        size="compact-xs"
        disabled={disabled}
        color="orange"
        tt="none"
        variant="light"
        style={{ cursor: "pointer" }}
        aria-label={`Find ${subtitle.name} subtitles`}
        onClick={onSearch}
      >
        <Language.Text span value={subtitle} long />
      </Button>
    );

  return (
    <SubtitleToolsMenu
      menu={{
        trigger: "hover",
        onOpen: () => setOpen(true),
        onClose: () => setOpen(false),
      }}
      selections={selections}
      onAction={async (action) => {
        if (action === "delete" && subtitle.path) {
          await remove.mutateAsync({
            seriesId,
            episodeId,
            form: {
              language: subtitle.code2,
              hi: subtitle.hi,
              forced: subtitle.forced,
              path: subtitle.path,
            },
          });
        }
      }}
    >
      <Badge
        variant={opened ? "highlight" : isEmbedded ? "light" : "filled"}
        color={isEmbedded ? "blue" : "teal"}
        tt="none"
      >
        <Language.Text span value={subtitle} long /> ·{" "}
        {isEmbedded ? "Embedded" : "File"}
      </Badge>
    </SubtitleToolsMenu>
  );
};

interface StatusProps {
  episode: Item.Episode;
  hasProfile: boolean;
  showAll?: boolean;
  disabled?: boolean;
  onSearch: (episode: Item.Episode, language: string) => void;
}

export const EpisodeSubtitles = ({
  episode,
  hasProfile,
  showAll,
  disabled,
  onSearch,
}: StatusProps) => {
  const [revealed, setRevealed] = useState(false);
  const hidden = episode.hiddenSubtitles ?? [];
  const available =
    showAll || revealed ? [...episode.subtitles, ...hidden] : episode.subtitles;
  const props = {
    seriesId: episode.sonarrSeriesId,
    episodeId: episode.sonarrEpisodeId,
    mediaTitle: episode.title,
  };
  return (
    <Stack gap={4}>
      <Group gap={6}>
        <Text size="xs" fw={600}>
          Available
        </Text>
        {available.map((track, index) => (
          <Subtitle
            key={[track.id, track.code2, index].join("-")}
            {...props}
            subtitle={track}
          />
        ))}
        {!available.length && !hidden.length && (
          <Text size="xs" c="dimmed">
            None detected
          </Text>
        )}
        {!showAll && !!hidden.length && (
          <Button
            size="compact-xs"
            variant="subtle"
            aria-expanded={revealed}
            onClick={() => setRevealed(!revealed)}
          >
            {revealed
              ? "Hide extra tracks"
              : "+" + hidden.length + " hidden by profile"}
          </Button>
        )}
      </Group>
      <Group gap={6}>
        <Text size="xs" fw={600}>
          Wanted by profile
        </Text>
        {episode.missingSubtitles.map((track, index) => (
          <Subtitle
            key={[track.code2, index].join("-")}
            {...props}
            missing
            disabled={disabled}
            subtitle={track}
            onSearch={() => onSearch(episode, track.code2)}
          />
        ))}
        {!episode.missingSubtitles.length && (
          <Text size="xs" c="dimmed">
            {hasProfile ? "None" : "No profile"}
          </Text>
        )}
      </Group>
    </Stack>
  );
};
