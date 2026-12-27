import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { collectionApi, FolderItem, FolderTrack } from "@/apis/raw/collection";
import { customRender, screen, waitFor } from "@/tests";
import SubtitleActions from "./SubtitleActions";

const settings = {
  general: { enabled_providers: ["example"] },
  translator: { translator_type: "gemini", gemini_keys: ["test"] },
};
vi.mock("@/apis/hooks", async (original) => ({
  ...(await original<typeof import("@/apis/hooks")>()),
  useSystemSettings: () => ({ data: settings }),
}));

const track: FolderTrack = {
  language: "en",
  embedded: true,
  partial: false,
  forced: false,
  hi: false,
  format: "pgs",
  name: "Track 7",
};
const item: FolderItem = {
  title: "Test",
  path: "Test.mkv",
  kind: "movie",
  poster: false,
  sidecars: [],
  embedded: ["en"],
  issue: null,
  tracks: [track],
  writable: true,
};
const result = {
  provider: "Example",
  release: "BluRay",
  forced: true,
  hi: false,
  score: 97,
  token: "choice",
};
const preview = {
  token: "temporary",
  filename: "Test.sl.srt",
  sample: "Hello",
  cues: 10,
  exists: false,
  writable: true,
};
const scan = { scanId: "demo", index: 8 };
const saved = vi.fn();
const show = (props: Partial<FolderItem> = {}, preferTranslation = false) =>
  customRender(
    <SubtitleActions
      {...scan}
      preferTranslation={preferTranslation}
      item={{ ...item, ...props }}
      language="sl"
      languages={[
        { value: "sl", label: "Slovenian" },
        { value: "en", label: "English" },
      ]}
      onSaved={saved}
    />,
  );
const button = (name: string) => screen.getByRole("button", { name });
const tab = (name: string) =>
  userEvent.click(screen.getByRole("tab", { name }));
const select = async (label: string, value: string) => {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await userEvent.click(
    await screen.findByRole("option", { hidden: true, name: value }),
  );
};

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.spyOn(collectionApi, "action").mockResolvedValue({ preview });
  vi.spyOn(collectionApi, "save").mockResolvedValue(undefined);
  vi.spyOn(collectionApi, "exportFile").mockResolvedValue(undefined);
  vi.spyOn(collectionApi, "job").mockResolvedValue({
    status: "completed",
    progress: 1,
    total: 1,
    preview,
  });
});
afterEach(() => vi.restoreAllMocks());

it("searches on demand, overrides language and kind once and saves only after preview", async () => {
  vi.mocked(collectionApi.action).mockResolvedValueOnce({ results: [result] });
  show();
  await select("Search as", "Episode");
  await select("Find subtitles in", "English");
  expect(collectionApi.action).not.toHaveBeenCalled();
  await userEvent.click(button("Search providers"));
  await screen.findByText("BluRay");
  expect(collectionApi.action).toHaveBeenCalledWith({
    ...scan,
    action: "search",
    language: "en",
    kind: "episode",
  });
  await userEvent.click(button("Download preview"));
  await screen.findByText("Hello");
  expect(collectionApi.action).toHaveBeenCalledWith({
    ...scan,
    action: "download",
    language: "en",
    token: result.token,
  });
  expect(collectionApi.save).not.toHaveBeenCalled();
  await userEvent.click(button("Save beside video"));
  await screen.findByText("Saved beside the video.");
  expect(vi.mocked(collectionApi.save).mock.calls[0][0]).toBe(preview.token);
  expect(saved).toHaveBeenCalledOnce();
  expect(button("Save beside video")).toBeDisabled();
});

it("offers translation after an empty search and polls only after explicit consent", async () => {
  vi.mocked(collectionApi.action)
    .mockResolvedValueOnce({ results: [] })
    .mockResolvedValueOnce({ job: 81 });
  vi.mocked(collectionApi.job).mockResolvedValueOnce({
    status: "running",
    progress: 1,
    total: 5,
  });
  show();
  await userEvent.click(button("Search providers"));
  await userEvent.click(
    await screen.findByRole("button", { name: "Translate a track" }),
  );
  expect(button("Start translation")).toBeDisabled();
  expect(collectionApi.job).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: /Send subtitle text to Google Gemini/,
    }),
  );
  await userEvent.click(button("Start translation"));
  await screen.findByText(/1 of 5/);
  expect(collectionApi.action).toHaveBeenCalledWith({
    ...scan,
    action: "translate",
    language: "en",
    target: "sl",
    service: "gemini",
    track: 0,
  });
  await screen.findByText(preview.filename, {}, { timeout: 5000 });
  expect(collectionApi.job).toHaveBeenCalledWith(81);
  expect(collectionApi.save).not.toHaveBeenCalled();
});

it.each([
  { exists: true, writable: true },
  { exists: false, writable: false },
])(
  "allows export without overwriting an existing file or writing to a read-only folder (%o)",
  async (permissions) => {
    vi.mocked(collectionApi.action).mockResolvedValueOnce({
      preview: { ...preview, ...permissions },
    });
    const { container } = show();
    await tab("Upload");
    const file = new File(["Example"], "Test.VTT", { type: "text/vtt" });
    await userEvent.upload(
      container.querySelector<HTMLInputElement>('input[type="file"]')!,
      file,
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "SDH" }));
    await userEvent.click(button("Preview upload"));
    await screen.findByText(preview.filename);
    expect(collectionApi.action).toHaveBeenCalledWith({
      ...scan,
      action: "upload",
      format: "vtt",
      text: "Example",
      hi: true,
      forced: false,
      language: "sl",
    });
    expect(button("Save beside video")).toBeDisabled();
    await userEvent.click(button("Export SRT"));
    await waitFor(() =>
      expect(collectionApi.exportFile).toHaveBeenCalledOnce(),
    );
    expect(collectionApi.save).not.toHaveBeenCalled();
    expect(saved).not.toHaveBeenCalled();
  },
);

it("asks about an unknown source language and preserves the scanned track index for OCR", async () => {
  show({
    tracks: [
      { ...track, partial: true },
      { ...track, language: "und" },
    ],
  });
  await tab("Convert / OCR");
  expect(button("Convert to SRT")).toBeDisabled();
  await select("Source language", "English");
  await userEvent.click(button("Convert to SRT"));
  await screen.findByText(preview.filename);
  expect(collectionApi.action).toHaveBeenCalledWith({
    ...scan,
    action: "convert",
    language: "en",
    track: 1,
  });
});

it("does not retry or save a failed sync", async () => {
  vi.mocked(collectionApi.action).mockResolvedValueOnce({ job: 3 });
  vi.mocked(collectionApi.job).mockResolvedValueOnce({
    status: "failed",
    progress: 0,
    total: 1,
  });
  show();
  await tab("Sync");
  await userEvent.click(button("Sync subtitles"));
  await screen.findByText("No preview was created");
  expect(collectionApi.action).toHaveBeenCalledExactlyOnceWith({
    ...scan,
    action: "sync",
    language: "en",
    track: 0,
  });
  expect(collectionApi.save).not.toHaveBeenCalled();
});

it("keeps the preview available for export if a save fails", async () => {
  vi.mocked(collectionApi.save).mockRejectedValueOnce(
    new Error("File already exists."),
  );
  show();
  await tab("Convert / OCR");
  await userEvent.click(button("Convert to SRT"));
  await userEvent.click(
    await screen.findByRole("button", { name: "Save beside video" }),
  );
  await screen.findByText("File already exists.");
  expect(button("Export SRT")).toBeEnabled();
  expect(saved).not.toHaveBeenCalled();
});

it("offers an upload path when no source track is available", async () => {
  show({ tracks: [] });
  await tab("Translate");
  expect(
    screen.queryByRole("button", { name: "Start translation" }),
  ).not.toBeInTheDocument();
  await userEvent.click(button("Upload a file"));
  expect(button("Preview upload")).toBeDisabled();
  expect(collectionApi.action).not.toHaveBeenCalled();
});

it("reopens a queued translation by job ID without storing captions or paying twice", async () => {
  vi.mocked(collectionApi.action).mockResolvedValueOnce({ job: 82 });
  vi.mocked(collectionApi.job).mockResolvedValueOnce({
    status: "pending",
    progress: 0,
    total: 11,
  });
  const first = show();
  await tab("Translate");
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: /Send subtitle text to Google Gemini/,
    }),
  );
  await userEvent.click(button("Start translation"));
  await screen.findByText(/0 of 11/);
  first.unmount();
  const key = "folder-subtitle-job:demo:8";
  expect(sessionStorage.getItem(key)).toBe("82");
  show();
  await screen.findByText(preview.filename, {}, { timeout: 5000 });
  expect(collectionApi.action).toHaveBeenCalledOnce();
  expect(collectionApi.job).toHaveBeenLastCalledWith(82);
  expect(sessionStorage.getItem(key)).toBe("82");
  await userEvent.click(button("Back to actions"));
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(button("Search providers")).toBeEnabled();
});

it("allows leaving an expired preview without resubmitting the job", async () => {
  const key = "folder-subtitle-job:demo:8";
  sessionStorage.setItem(key, "9");
  vi.mocked(collectionApi.job).mockRejectedValueOnce(
    new Error("Preview expired."),
  );
  show();
  await screen.findByText("Preview expired.");
  await userEvent.click(button("Back to actions"));
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(collectionApi.action).not.toHaveBeenCalled();
});

it("opens translation first for a profile without starting a paid request", async () => {
  show({}, true);
  expect(button("Start translation")).toBeDisabled();
  await tab("Search");
  expect(button("Search providers")).toBeEnabled();
  expect(collectionApi.action).not.toHaveBeenCalled();
});
