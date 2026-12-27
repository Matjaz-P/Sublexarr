import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vitest } from "vitest";
import {
  useEpisodeSubtitleModification,
  useSubtitleAction,
} from "@/apis/hooks";
import { useModals } from "@/modules/modals";
import { customRender, screen } from "@/tests";
import { EpisodeSubtitles, Subtitle } from "./components";

vitest.mock("@/apis/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/apis/hooks")>();
  return {
    ...actual,
    useSubtitleAction: vitest.fn(),
    useEpisodeSubtitleModification: vitest.fn(),
  };
});

vitest.mock("@/modules/modals", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/modals")>();
  return { ...actual, useModals: vitest.fn() };
});

const mockUseSubtitleAction = vitest.mocked(useSubtitleAction);
const mockUseEpisodeSubtitleModification = vitest.mocked(
  useEpisodeSubtitleModification,
);
const mockUseModals = vitest.mocked(useModals);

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
  code2: "en",
  name: "English",
  hi: false,
  forced: false,
  path: null,
  embeddedTrackId: 1,
  fileSize: 0,
  id: 2,
} as Subtitle;

beforeEach(() => {
  mockUseSubtitleAction.mockReturnValue({
    mutateAsync: vitest.fn(),
  } as unknown as ReturnType<typeof useSubtitleAction>);
  mockUseEpisodeSubtitleModification.mockReturnValue({
    download: { mutateAsync: vitest.fn() },
    remove: { mutateAsync: vitest.fn() },
  } as unknown as ReturnType<typeof useEpisodeSubtitleModification>);
  mockUseModals.mockReturnValue({
    openContextModal: vitest.fn(),
    openConfirmModal: vitest.fn(),
    closeSelf: vitest.fn(),
    closeModal: vitest.fn(),
    openModal: vitest.fn(),
    closeAll: vitest.fn(),
  } as unknown as ReturnType<typeof useModals>);
});
const renderSubtitle = (
  props?: Partial<React.ComponentProps<typeof Subtitle>>,
) => {
  customRender(
    <Subtitle
      seriesId={1}
      episodeId={2}
      mediaTitle="Episode Title"
      subtitle={externalSubtitle}
      {...props}
    />,
  );
};

describe("Subtitle", () => {
  it("renders an external subtitle", () => {
    renderSubtitle();
    expect(screen.getByText("English")).toBeInTheDocument();
  });

  it("renders an embedded subtitle", () => {
    renderSubtitle({ subtitle: embeddedSubtitle });
    expect(screen.getByText("English")).toBeInTheDocument();
  });

  it("renders a missing subtitle", () => {
    renderSubtitle({ missing: true, subtitle: embeddedSubtitle });
    expect(screen.getByText("English")).toBeInTheDocument();
  });
});

describe("Episode subtitle status", () => {
  const episode = {
    sonarrSeriesId: 1,
    sonarrEpisodeId: 2,
    title: "One",
    subtitles: [externalSubtitle],
    hiddenSubtitles: [{ ...embeddedSubtitle, name: "Spanish", code2: "es" }],
    missingSubtitles: [{ ...externalSubtitle, code2: "sl", name: "Slovenian" }],
  } as Item.Episode;
  it("distinguishes existing files, extra tracks and one-off language searches", async () => {
    const onSearch = vitest.fn();
    customRender(
      <EpisodeSubtitles episode={episode} hasProfile onSearch={onSearch} />,
    );
    expect(screen.getByText("Available")).toBeInTheDocument();
    expect(screen.getByText("English").parentElement).toHaveTextContent(
      "English · File",
    );
    expect(screen.queryByText("Spanish")).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /hidden by profile/ }),
    );
    expect(screen.getByText("Spanish").parentElement).toHaveTextContent(
      "Spanish · Embedded",
    );
    expect(screen.getByText("Wanted by profile")).toBeInTheDocument();
    expect(onSearch).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Find Slovenian subtitles" }),
    );
    expect(onSearch).toHaveBeenCalledWith(episode, "sl");
  });
  it.each([true, false])(
    "keeps an empty index distinct from no wanted languages (assigned %s)",
    (hasProfile) => {
      customRender(
        <EpisodeSubtitles
          episode={{
            ...episode,
            subtitles: [],
            hiddenSubtitles: [],
            missingSubtitles: [],
          }}
          hasProfile={hasProfile}
          onSearch={vitest.fn()}
        />,
      );
      expect(screen.getByText("None detected")).toBeInTheDocument();
      expect(
        screen.getByText(hasProfile ? "None" : "No profile"),
      ).toBeInTheDocument();
    },
  );
});
