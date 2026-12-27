import { Anchor, Badge, Button, Code, Group, Stack, Text } from "@mantine/core";
import { faClosedCaptioning } from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import { QueryKeys } from "@/apis/queries/keys";
import api from "@/apis/raw";
import { useModals } from "@/modules/modals";
import { Environment } from "@/utilities";
import Action from "./inputs/Action";

type Props = { type: "movie" | "episode"; id: number };

const issues = {
  local:
    "Inspection needs a local video file. Check the path mapping and media mount.",
  unavailable:
    "Sublexarr cannot open this file. Check the media mount, path mapping and read permissions.",
  unreadable:
    "The file is accessible but its tracks could not be read. Check the file format and integrity.",
  disabled:
    "Embedded subtitle indexing is off. Enable it under Settings → Subtitles → Files, then use Scan Disk.",
  probe: "Install PyAV on the Sublexarr server to inspect embedded tracks.",
};

type Track = Awaited<
  ReturnType<typeof api.subtitles.inspect>
>["tracks"][number];

const explanation = (track: Track, type: Props["type"]) => {
  switch (track.status) {
    case "indexed":
      return "Indexed";
    case "hidden":
      return type === "episode"
        ? "Indexed but hidden by the profile. Turn on Show all tracks to reveal it."
        : "Indexed but hidden by the profile. Reveal hidden tracks on the movie page.";
    case "pending":
      return "Found in the video. Run Scan Disk to add it to the library.";
    case "different":
      return "The library has different metadata for this stream. Run Scan Disk and check the language tag.";
    case "filtered":
      return (
        "Skipped because Ignore Embedded " + track.filter + " Subtitles is on."
      );
    case "commentary":
      return "Commentary is excluded from subtitle indexing.";
    case "unknown":
      return "No recognized language tag or label. Check the track in your player before setting a default language.";
    case "unverified":
      return "MediaInfo uses different track numbers. Check the episode or movie after Scan Disk.";
    case "disabled":
      return null;
  }
};

export const TrackDetails = ({ type, id }: Props) => {
  const { data, isError, isFetching } = useQuery({
    queryKey: [QueryKeys.Subtitles, "inspect", type, id],
    queryFn: () => api.subtitles.inspect(type, id),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  if (isFetching) return <Text role="status">Reading video metadata…</Text>;
  if (isError || !data)
    return <Text role="alert">Could not inspect this library entry.</Text>;
  return (
    <Stack gap="sm">
      {data.path && (
        <Code style={{ overflowWrap: "anywhere" }}>{data.path}</Code>
      )}
      {data.issue && (
        <Text role="alert" size="sm" c="orange">
          {issues[data.issue]}
        </Text>
      )}
      {data.tracks.map((track) => (
        <Stack gap={3} key={track.index}>
          <Group gap="xs">
            <Text size="sm" c="dimmed">
              #{track.index}
            </Text>
            <Text fw={600}>{track.language}</Text>
            <Badge variant="light">{track.codec}</Badge>
            {track.bitmap && <Badge variant="outline">Image</Badge>}
            {track.sdh && <Badge variant="outline">SDH</Badge>}
            {track.forced ? (
              <Badge variant="outline">Forced</Badge>
            ) : (
              track.partial &&
              track.status !== "commentary" && (
                <Badge variant="outline">Partial</Badge>
              )
            )}
            {track.source === "label" && (
              <Badge variant="outline">From label</Badge>
            )}
            {track.source === "default" && (
              <Badge variant="outline">Assumed language</Badge>
            )}
          </Group>
          {track.status !== "disabled" && (
            <Text size="sm" c={track.status === "indexed" ? "teal" : undefined}>
              {explanation(track, type)}
            </Text>
          )}
        </Stack>
      ))}
      {data.tracks.length ? (
        <Group gap="xs">
          {(data.issue === "disabled" ||
            data.tracks.some(
              (track) =>
                track.status === "filtered" || track.status === "hidden",
            )) && (
            <Anchor
              size="sm"
              href={
                Environment.baseUrl + "/settings/subtitles/files?advanced=1"
              }
            >
              Embedded subtitle settings
            </Anchor>
          )}
          {data.tracks.some(
            (track) => track.status === "unknown" || track.source === "default",
          ) && (
            <Anchor
              size="sm"
              href={
                Environment.baseUrl + "/settings/subtitles/languages?advanced=1"
              }
            >
              Unknown language settings
            </Anchor>
          )}
        </Group>
      ) : (
        (!data.issue || data.issue === "disabled") && (
          <Text size="sm">
            No embedded subtitle streams found. The player may use a separate
            file or an online source. Captions that remain when subtitles are
            off may be burned into the video.
          </Text>
        )
      )}
    </Stack>
  );
};

export const InspectTracks = (props: Props) => {
  const { openModal } = useModals();
  const open = () =>
    openModal({
      title: "Embedded subtitle tracks",
      children: <TrackDetails {...props} />,
    });
  return props.type === "movie" ? (
    <Button size="xs" variant="default" onClick={open}>
      Inspect tracks
    </Button>
  ) : (
    <Action label="Inspect tracks" icon={faClosedCaptioning} onClick={open} />
  );
};
