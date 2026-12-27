import { useState } from "react";
import {
  Alert,
  Anchor,
  Button,
  Group,
  Select,
  Stack,
  Text,
} from "@mantine/core";
import { useSystemSettings } from "@/apis/hooks";
import TranslationForm from "@/components/forms/TranslationForm";
import { useModals } from "@/modules/modals";
import { Environment, isMovie, toPython } from "@/utilities";
import { configured } from "@/utilities/translatorConfigured";

interface Props {
  item: Item.Movie | Item.Episode;
  languages: Language.Info[];
  target?: string;
  onUpload: () => void;
  onSearch: () => void;
}

export const TitleTranslation = ({
  item,
  languages,
  target,
  onUpload,
  onSearch,
}: Props) => {
  const { data: settings, isPending } = useSystemSettings();
  const { closeSelf } = useModals();
  const [picked, setPicked] = useState<string | null>(null);
  const tracks = [
    ...(item.subtitles ?? []),
    ...(item.hiddenSubtitles ?? []),
  ].filter((track) => track.id != null && !!track.code2);
  const source =
    tracks.find((t) => String(t.id) === picked) ??
    tracks.find((t) => t.code2 !== target && !t.forced && t.path) ??
    tracks.find((t) => t.code2 !== target) ??
    tracks[0];
  const service = settings?.translator;
  const ready = service && configured(service);
  return (
    <Stack maw={560} mx="auto" w="100%">
      {source ? (
        <Select
          label="Translate from"
          allowDeselect={false}
          data={tracks.map((t, i) => ({
            value: String(t.id),
            label: [
              t.name || t.code2,
              t.forced ? "Forced" : "",
              t.hi ? "SDH" : "",
              t.path?.split(/[\\/]/).pop() ||
                `Embedded track ${t.embeddedTrackId ?? i + 1}`,
            ]
              .filter(Boolean)
              .join(" · "),
          }))}
          value={String(source.id)}
          onChange={setPicked}
        />
      ) : (
        <Alert title="A source subtitle is needed">
          <Text size="sm">
            Search for a subtitle in a language the translator can read, upload
            one, or scan the video for embedded tracks. Text burned into the
            picture cannot be selected.
          </Text>
          <Group mt="sm">
            <Button variant="light" onClick={onSearch}>
              Find a source
            </Button>
            <Button variant="default" onClick={onUpload}>
              Upload a file
            </Button>
          </Group>
        </Alert>
      )}
      {!isPending && !ready && (
        <Alert color="orange" title="Set up a translation service">
          Choose a service such as Gemini, OpenAI or Claude and enter its
          connection details.
        </Alert>
      )}
      {source && ready && (
        <TranslationForm
          key={source.id}
          item={item}
          target={target}
          choices={languages}
          selections={[
            {
              id: isMovie(item) ? item.radarrId : item.sonarrEpisodeId,
              subtitlesId: source.id,
              type: isMovie(item) ? "movie" : "episode",
              path: source.path || null,
              language: source.code2,
              mediaTitle: item.title,
              forced: toPython(source.forced),
              hi: toPython(source.hi),
            },
          ]}
        />
      )}
      <Anchor
        href={`${Environment.baseUrl}/settings/ai/provider`}
        onClick={closeSelf}
        size="sm"
      >
        {ready ? "Change translation service" : "Set up translation"}
      </Anchor>
    </Stack>
  );
};
