import { useCallback, useRef, useState } from "react";
import { Button, Group, List, Modal, Stack, Text } from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { useSystemSettings } from "@/apis/hooks";
import { QueryKeys } from "@/apis/queries/keys";

type Media = Item.Movie | Item.Episode;
type Destination = {
  item: Media | Pick<FormType.ModifySubtitle, "type" | "id">;
  language: string;
  forced: boolean;
  hi: boolean;
};

interface Review {
  paths: string[];
  duplicate: boolean;
  recent: boolean;
  run: VoidFunction;
}

// Provider results can use a regional basename where the index uses a two-letter code.
const languageAliases: Record<string, string> = {
  "pt-br": "pb",
  "pt-pt": "pt",
  "zh-tw": "zt",
  "es-mx": "ea",
  "es-419": "ea",
};

const variant = (language: string, forced: boolean, hi: boolean) => {
  const lower = language.toLowerCase();
  return [
    languageAliases[lower] ?? lower,
    forced ? "forced" : hi ? "hi" : "normal",
  ].join("/");
};

const mediaKey = (item: Destination["item"]) => {
  if ("radarrId" in item) return [QueryKeys.Movies, item.radarrId];
  if ("sonarrEpisodeId" in item)
    return [QueryKeys.Episodes, item.sonarrEpisodeId];
  return [
    item.type === "movie" ? QueryKeys.Movies : QueryKeys.Episodes,
    item.id,
  ];
};

// The final extension and folder depend on the provider and server settings.
// Flag possible collisions with indexed files. Embedded streams are read-only.
export const useSubtitleWriteGuard = (
  operation: "Download" | "Upload" | "Translate",
) => {
  const client = useQueryClient();
  const { data: settings } = useSystemSettings();
  // Translation always includes the target language in the output filename.
  const single =
    operation !== "Translate" && !!settings?.general?.single_language;
  const [review, setReview] = useState<Review>();
  const completed = useRef(new Set<string>());

  const check = useCallback(
    (
      destinations: Destination[],
      submit: (markSaved: VoidFunction) => void,
    ) => {
      const paths = new Set<string>();
      const keys = destinations.map(({ item, language, forced, hi }) => {
        const cacheKey = mediaKey(item);
        const target = variant(language, forced, hi);
        // The title dialog can outlive a refetch. Include new tracks from the
        // detail cache and the original selection, even those hidden by a profile.
        const current = client.getQueryData<Media>(cacheKey);
        for (const source of [
          "subtitles" in item ? item : undefined,
          current,
        ]) {
          for (const track of [
            ...(source?.subtitles ?? []),
            ...(source?.hiddenSubtitles ?? []),
          ]) {
            if (
              track.path &&
              (single ||
                variant(track.code2, track.forced, track.hi) === target)
            ) {
              paths.add(track.path);
            }
          }
        }
        return [...cacheKey, single ? "single" : target].join("/");
      });
      const recent = keys.some((key) => completed.current.has(key));
      const duplicate = keys.length !== new Set(keys).size;
      const run = () =>
        submit(() => keys.forEach((key) => completed.current.add(key)));
      if (paths.size || duplicate || recent) {
        setReview({ paths: Array.from(paths), duplicate, recent, run });
      } else {
        run();
      }
    },
    [client, single],
  );

  const confirmation = review && (
    <Modal
      opened
      title="A subtitle file may be replaced"
      onClose={() => setReview(undefined)}
      withCloseButton={false}
      centered
    >
      <Stack>
        {!!review.paths.length && (
          <>
            <Text size="sm">
              Sublexarr found existing subtitle files that could have the same
              output name.
            </Text>
            <List size="sm" style={{ overflowWrap: "anywhere" }}>
              {review.paths.map((path) => (
                <List.Item key={path}>{path}</List.Item>
              ))}
            </List>
          </>
        )}
        {review.recent && (
          <Text size="sm">
            You already saved a subtitle for this destination in this dialog.
          </Text>
        )}
        {review.duplicate && (
          <Text size="sm">
            Several selected subtitles may write to the same file. Review the
            language and type of each selection.
          </Text>
        )}
        {single && (
          <Text size="sm">
            Single Language is enabled. Files can share a name even in different
            languages.
          </Text>
        )}
        <Text size="sm">
          If the filename matches, the existing file will be overwritten.
        </Text>
        {/* Mantine listens for Escape on window in both dialogs. Keep the
            underlying search results and form selections when cancelling. */}
        <Group
          justify="end"
          onKeyDown={(event) => {
            if (event.key === "Escape") setReview(undefined);
          }}
        >
          <Button
            type="button"
            variant="default"
            data-autofocus
            data-mantine-stop-propagation
            onClick={() => setReview(undefined)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            color="orange"
            data-mantine-stop-propagation
            onClick={() => {
              setReview(undefined);
              review.run();
            }}
          >
            {operation} anyway
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
  return { check, confirmation };
};
