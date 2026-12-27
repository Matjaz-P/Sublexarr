import { UseQueryResult } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { customRender, screen } from "@/tests";
import { ManualSearchView } from "./ManualSearchModal";

const submit = vi.fn();
vi.mock("@/apis/hooks", async (original) => ({
  ...(await original<typeof import("@/apis/hooks")>()),
  useSystemSettings: () => ({
    data: {
      general: { enabled_providers: ["example"] },
      translator: {
        translator_type: "gemini",
        gemini_keys: ["test-only"],
        preferred_target: "sl",
      },
    },
  }),
  useSubtitleAction: () => ({ mutateAsync: submit }),
  useLanguages: () => ({
    data: [
      { code2: "en", name: "English", enabled: true },
      { code2: "fr", name: "French", enabled: false },
    ],
  }),
}));

const movie = {
  radarrId: 13,
  title: "Example",
  path: "Movie.mkv",
  profileId: null,
  subtitles: [],
  missingSubtitles: [],
  hiddenSubtitles: [
    {
      id: 7,
      code2: "en",
      name: "English",
      path: null,
      hi: false,
      forced: false,
      embeddedTrackId: 1,
    },
  ],
} as unknown as Item.Movie;

const renderTitle = (
  profile?: Language.Profile,
  item = movie,
  startWithSearch = false,
) => {
  const refetch = vi.fn();
  const query = vi.fn().mockReturnValue({
    data: [],
    isFetching: false,
    refetch,
  } as unknown as UseQueryResult<SearchResultType[]>);
  customRender(
    <ManualSearchView
      item={item}
      query={query}
      download={vi.fn()}
      profile={profile}
      startWithSearch={startWithSearch}
    />,
  );
  return { query, refetch };
};

it("carries a one-off language through an empty search and waits for confirmation", async () => {
  submit.mockClear();
  const user = userEvent.setup();
  const { query, refetch } = renderTitle();
  expect(screen.getByRole("button", { name: "Search" })).toBeDisabled();
  await user.click(
    screen.getByRole("combobox", { name: "Language for this search" }),
  );
  await user.click(
    screen.getByRole("option", { name: "French", hidden: true }),
  );
  expect(query).toHaveBeenLastCalledWith(13, "fr");
  expect(refetch).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Search" }));
  expect(refetch).toHaveBeenCalledTimes(1);
  await user.click(
    screen.getByRole("button", { name: "Translate an existing subtitle" }),
  );
  expect(await screen.findByDisplayValue("French")).toBeInTheDocument();
  expect(
    screen.getByDisplayValue(/English · Embedded track/),
  ).toBeInTheDocument();
  expect(submit).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Start translation" }));
  expect(submit).toHaveBeenCalledWith({
    action: "translate",
    form: expect.objectContaining({
      type: "movie",
      id: 13,
      subtitlesId: 7,
      path: null,
      language: "fr",
    }),
  });
});

it("opens translation first and offers an upload if no source exists", async () => {
  submit.mockClear();
  const { refetch } = renderTitle(
    {
      name: "French",
      items: [{ language: "fr" }],
      preferTranslation: true,
    } as Language.Profile,
    { ...movie, hiddenSubtitles: [] },
  );
  expect(screen.getByText("A source subtitle is needed")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Upload a file" }));
  expect(screen.getByText("Choose subtitle files")).toBeInTheDocument();
  expect(refetch).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
});

it("opens explicit manual searches on providers even for a translation-first profile", () => {
  const { refetch } = renderTitle(
    {
      name: "Test profile",
      items: [],
      preferTranslation: true,
    } as unknown as Language.Profile,
    movie,
    true,
  );
  expect(screen.getByRole("tab", { name: "Search providers" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(refetch).not.toHaveBeenCalled();
});
