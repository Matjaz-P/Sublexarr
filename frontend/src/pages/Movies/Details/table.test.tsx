import userEvent from "@testing-library/user-event";
import { describe, expect, it, vitest } from "vitest";
import { useMovieSubtitleModification } from "@/apis/hooks";
import { customRender, screen } from "@/tests";
import Table from "./table";

vitest.mock("@/apis/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/apis/hooks")>();
  return { ...actual, useMovieSubtitleModification: vitest.fn() };
});

const mockUseMovieSubtitleModification = vitest.mocked(
  useMovieSubtitleModification,
);
const externalSubtitle = {
  code2: "en",
  name: "English",
  hi: false,
  forced: false,
  path: "/subtitles/sub.srt",
  embeddedTrackId: null,
  fileSize: 0,
  id: 1,
} as Subtitle;

const embeddedSubtitle = {
  code2: "fr",
  name: "French",
  hi: false,
  forced: false,
  path: null,
  embeddedTrackId: 1,
  fileSize: 0,
  id: 2,
} as Subtitle;

const movie = {
  radarrId: 1,
  title: "Movie Title",
  path: "/movies/movie.mkv",
  monitored: true,
  audioLanguage: [],
  profileId: 1,
  fanart: "",
  overview: "",
  imdbId: "tt123",
  alternativeTitles: [],
  poster: "",
  year: "2024",
  tags: [],
  sceneName: "",
  subtitles: [externalSubtitle, embeddedSubtitle],
  missingSubtitles: [],
} as Item.Movie;

const renderTable = (props?: Partial<React.ComponentProps<typeof Table>>) => {
  mockUseMovieSubtitleModification.mockReturnValue({
    download: { mutateAsync: vitest.fn(), isPending: false },
    remove: { mutateAsync: vitest.fn(), isPending: false },
    upload: { mutateAsync: vitest.fn(), isPending: false },
  } as unknown as ReturnType<typeof useMovieSubtitleModification>);
  const onSearch = vitest.fn();
  const onManualSearch = vitest.fn();
  customRender(
    <Table
      movie={movie}
      onSearch={onSearch}
      onManualSearch={onManualSearch}
      {...props}
    />,
  );
  return { onSearch, onManualSearch };
};

describe("Movie subtitles", () => {
  it("distinguishes existing separate files from embedded tracks and allows a one-off search for a complete profile", async () => {
    const { onSearch, onManualSearch } = renderTable();
    expect(screen.getByText("File")).toBeInTheDocument();
    expect(screen.getByText("Embedded")).toBeInTheDocument();
    expect(screen.getByText("Video track 1")).toBeInTheDocument();
    expect(screen.getByText("/subtitles/sub.srt")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Wanted by profile" }),
    ).toHaveTextContent("None");
    await userEvent.click(
      screen.getByRole("button", { name: "Manual search" }),
    );
    expect(onManualSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).not.toHaveBeenCalled();
  });

  it("reveals hidden tracks separately from outstanding profile requests", async () => {
    const { onSearch } = renderTable({
      movie: {
        ...movie,
        subtitles: [],
        hiddenSubtitles: [embeddedSubtitle],
        missingSubtitles: [
          { ...externalSubtitle, forced: true },
          { ...externalSubtitle, hi: true },
        ],
      },
    });
    expect(screen.getByText("1 hidden by profile")).toBeInTheDocument();
    expect(
      screen.queryByText("None detected", { exact: false }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("French")).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("switch", { name: "Show all tracks" }),
    );
    expect(screen.getByText("French")).toBeInTheDocument();
    expect(screen.getByText("English · SDH")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Find English · Forced subtitles" }),
    );
    expect(onSearch).toHaveBeenCalledWith("en");
  });

  it("keeps manual search available without an index or profile", async () => {
    const { onManualSearch } = renderTable({
      movie: { ...movie, subtitles: [], profileId: null },
    });
    expect(screen.getByText(/None detected/)).toBeInTheDocument();
    expect(screen.getByText(/No profile assigned/)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Manual search" }),
    );
    expect(onManualSearch).toHaveBeenCalledTimes(1);
  });

  it("disables manual requests while another action is running", () => {
    renderTable({
      movie: { ...movie, missingSubtitles: [externalSubtitle] },
      disabled: true,
    });
    expect(
      screen.getByRole("button", { name: "Manual search" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Find English subtitles" }),
    ).toBeDisabled();
  });
});
