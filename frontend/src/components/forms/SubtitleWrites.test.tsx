import { Modal } from "@mantine/core";
import { UseQueryResult } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { ManualSearchView } from "@/components/modals/ManualSearchModal";
import { customRender, screen } from "@/tests";
import MovieUploadForm from "./MovieUploadForm";
import SeriesUploadForm from "./SeriesUploadForm";

const english = { code2: "en", name: "English", enabled: true };
const french = { code2: "fr", name: "French", enabled: true };
const settings = {
  general: { single_language: false, enabled_providers: ["provider"] },
  translator: {
    translator_type: "gemini",
    gemini_keys: ["test-key"],
    preferred_target: "fr",
  },
};
const files = [new File(["Caption"], "video.fr.srt")];
const existing = {
  id: 210,
  code2: "fr",
  name: "French",
  forced: false,
  hi: false,
  path: "/media/video.fr.srt",
  embeddedTrackId: null,
};
const embedded = {
  ...existing,
  id: 220,
  code2: "en",
  name: "English",
  path: null,
  embeddedTrackId: 4,
};
const movie = {
  title: "Title",
  radarrId: 140,
  path: "/media/video.mkv",
  profileId: null,
  subtitles: [embedded],
  hiddenSubtitles: [existing],
  missingSubtitles: [],
} as unknown as Item.Movie;
const episode = {
  title: "Episode",
  sonarrSeriesId: 130,
  sonarrEpisodeId: 120,
  path: "/media/episode.mkv",
  season: 1,
  episode: 2,
  subtitles: [embedded],
  hiddenSubtitles: [existing],
  missingSubtitles: [],
} as unknown as Item.Episode;
const result = {
  score: 99,
  language: "fr",
  hearingImpaired: "False",
  forced: "False",
  provider: "Example",
  releaseInfo: ["Example release"],
  matches: [],
  dontMatches: [],
  originalFormat: "False",
} as unknown as SearchResultType;
const download = vi.fn();
const translate = vi.fn();
const upload = vi.fn();

vi.mock("@/apis/hooks", async (original) => ({
  ...(await original<typeof import("@/apis/hooks")>()),
  useSystemSettings: () => ({ data: settings }),
  useSubtitleAction: () => ({ mutateAsync: translate }),
  useMovieSubtitleModification: () => ({ upload: { mutate: upload } }),
  useEpisodeSubtitleModification: () => ({ upload: { mutate: upload } }),
  useEpisodesBySeriesId: () => ({ data: [episode] }),
  useSubtitleInfos: () => ({ data: undefined }),
  useLanguageProfiles: () => ({ data: [] }),
  useLanguages: () => ({ data: [english, french] }),
}));

vi.mock("@/apis/hooks/languages", async (original) => ({
  ...(await original<typeof import("@/apis/hooks/languages")>()),
  useLanguages: () => ({ data: [english, french] }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  settings.general.single_language = false;
});
const button = (name: string) => screen.getByRole("button", { name });
const renderSearch = (
  item: Item.Movie | Item.Episode = movie,
  results = [result],
) => {
  const query = () =>
    ({ data: results, refetch: vi.fn() }) as unknown as UseQueryResult<
      SearchResultType[]
    >;
  customRender(
    <ManualSearchView
      item={item}
      download={download}
      query={query}
      initialLanguage={results[0].language}
    />,
  );
};

it.each([movie, episode])(
  "waits for confirmation before replacing a hidden file on $title",
  async (item) => {
    renderSearch(item);
    await userEvent.click(button("Search"));
    await userEvent.click(button("Download"));
    expect(await screen.findByText(existing.path)).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
    await userEvent.click(button("Cancel"));
    expect(download).not.toHaveBeenCalled();
    await userEvent.click(button("Download"));
    await userEvent.click(button("Download anyway"));
    expect(download).toHaveBeenCalledExactlyOnceWith(item, result);
  },
);

it("distinguishes forced subtitles from full dialogue and warns on a second download before the index refreshes", async () => {
  const forced = { ...result, forced: "True" } as SearchResultType;
  renderSearch(movie, [forced, { ...forced, provider: "Other" }]);
  await userEvent.click(button("Search"));
  await userEvent.click(screen.getAllByRole("button", { name: "Download" })[0]);
  expect(download).toHaveBeenCalledExactlyOnceWith(movie, forced);
  await userEvent.click(button("Download"));
  expect(await screen.findByText(/already saved/)).toBeInTheDocument();
  expect(download).toHaveBeenCalledTimes(1);
});

it("checks target files before paid translation and keeps the selected language on cancel", async () => {
  renderSearch(episode);
  await userEvent.click(screen.getByRole("tab", { name: "Translate" }));
  await screen.findByDisplayValue("French");
  await userEvent.click(button("Start translation"));
  expect(await screen.findByText(existing.path)).toBeInTheDocument();
  expect(translate).not.toHaveBeenCalled();
  await userEvent.click(button("Cancel"));
  expect(screen.getByDisplayValue("French")).toBeInTheDocument();
  await userEvent.click(button("Start translation"));
  await userEvent.click(button("Translate anyway"));
  expect(translate).toHaveBeenCalledExactlyOnceWith({
    action: "translate",
    form: expect.objectContaining({
      id: 120,
      subtitlesId: 220,
      language: "fr",
    }),
  });
});

it("confirms uploads with a single-language filename even if the existing language differs", async () => {
  settings.general.single_language = true;
  customRender(
    <MovieUploadForm files={files} movie={movie} target={english} />,
  );
  await userEvent.click(button("Upload"));
  expect(
    await screen.findByText(/Single Language is enabled/),
  ).toBeInTheDocument();
  expect(upload).not.toHaveBeenCalled();
  await userEvent.click(button("Upload anyway"));
  expect(upload).toHaveBeenCalledExactlyOnceWith({
    radarrId: 140,
    form: expect.objectContaining({ language: "en" }),
  });
});

it("checks the selected episode and lets the user cancel an upload without closing the form", async () => {
  const close = vi.fn();
  customRender(
    <Modal opened onClose={close}>
      <SeriesUploadForm
        files={files}
        series={{ sonarrSeriesId: 130, profileId: null } as Item.Series}
        selectedEpisode={episode}
        target={french}
      />
    </Modal>,
  );
  await userEvent.click(button("Upload"));
  expect(await screen.findByText(existing.path)).toBeInTheDocument();
  button("Cancel").focus();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByText(existing.path)).not.toBeInTheDocument();
  expect(close).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
  expect(button("Upload")).toBeEnabled();
});

it("does not warn for a matching embedded stream alone", async () => {
  customRender(
    <MovieUploadForm files={files} movie={movie} target={english} />,
  );
  await userEvent.click(button("Upload"));
  expect(upload).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("warns when files in the same upload share a destination", async () => {
  customRender(
    <MovieUploadForm
      files={[...files, new File(["Other"], "other.srt")]}
      movie={movie}
      target={english}
    />,
  );
  await userEvent.click(button("Upload"));
  expect(
    await screen.findByText(/Several selected subtitles/),
  ).toBeInTheDocument();
  expect(upload).not.toHaveBeenCalled();
});
