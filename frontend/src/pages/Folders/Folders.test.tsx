import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { collectionApi, FolderOptions, ScanState } from "@/apis/raw/collection";
import { customRender, screen, waitFor } from "@/tests";
import Folders from "./index";

vi.mock("@/apis/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/apis/hooks")>()),
  useLanguageProfiles: () => ({ data: [{ profileId: 7, name: "Bilingual" }] }),
  useSystemSettings: () => ({
    data: {
      general: { instance_name: "Sublexarr" },
      translator: { preferred_target: "sl" },
    },
  }),
}));

const options: FolderOptions = {
  available: true,
  canProbe: true,
  root: "/shared/media",
  folders: ["Movies"],
  languages: { sl: "Slovenian", en: "English" },
};
const scan = { folder: "Movies", id: "demo", recursive: true, embedded: true };
const empty = { sidecars: [], embedded: [], poster: false, issue: null };
const result: ScanState = {
  ...scan,
  status: "complete",
  warnings: 0,
  items: [
    {
      ...empty,
      title: "Afterglow",
      path: "Afterglow.mkv",
      poster: true,
      sidecars: ["sl"],
    },
    { ...empty, title: "Borealis", path: "Borealis.mkv", embedded: ["en"] },
    { ...empty, title: "Caldera", path: "Caldera.mp4", sidecars: ["und"] },
    {
      ...empty,
      title: "Dusk",
      path: "Dusk.mp4",
      issue: "Could not read embedded tracks.",
    },
  ],
};

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(collectionApi, "options").mockResolvedValue(options);
  vi.spyOn(collectionApi, "status").mockResolvedValue({ status: "idle" });
});
afterEach(() => vi.restoreAllMocks());

it("scans only on request, remembers folder choices and works with no manager", async () => {
  const user = userEvent.setup();
  const start = vi
    .spyOn(collectionApi, "start")
    .mockImplementation(async () => {
      vi.mocked(collectionApi.status).mockResolvedValue(result);
    });
  customRender(<Folders />);
  const input = await screen.findByRole("combobox", { name: "Subfolder" });
  expect(start).not.toHaveBeenCalled();
  await user.type(input, "Movies");
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Scan folder" }));
  expect(start.mock.calls[0][0]).toEqual({
    folder: "Movies",
    recursive: true,
    embedded: true,
  });
  await screen.findByText("Movies · 4 of 4 videos");
  expect(localStorage.getItem("folder-scan-options")).toContain("Movies");
  expect(
    screen.queryByRole("combobox", { name: "Subfolder" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Change folder" }));
  expect(screen.getByRole("combobox", { name: "Subfolder" })).toHaveValue(
    "Movies",
  );
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByAltText("Afterglow")).toHaveAttribute(
    "src",
    "/images/collection/demo/0",
  );
  await user.click(screen.getByText("Missing"));
  expect(screen.getByRole("link", { name: "Borealis" })).toBeInTheDocument();
  expect(screen.getByText("Movies · 1 of 4 videos")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Table" }));
  await user.click(screen.getByText("Review"));
  expect(screen.getByText("Movies · 2 of 4 videos")).toBeInTheDocument();
  expect(screen.getByText("Dusk.mp4")).toBeInTheDocument();
  await user.type(screen.getByPlaceholderText("Search videos"), "cald");
  expect(screen.getByText("Caldera.mp4")).toBeInTheDocument();
  expect(screen.queryByText("Dusk.mp4")).not.toBeInTheDocument();
});

it("cancels the active scan by ID", async () => {
  vi.mocked(collectionApi.status).mockResolvedValue({
    ...scan,
    status: "scanning",
    checked: 3,
    total: 10,
  });
  const stop = vi.spyOn(collectionApi, "stop").mockImplementation(async () => {
    vi.mocked(collectionApi.status).mockResolvedValue({ status: "cancelled" });
  });
  customRender(<Folders />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Stop scan" }),
  );
  await waitFor(() => expect(stop.mock.calls[0][0]).toBe("demo"));
  await screen.findByText(/Scan stopped/);
});

it("explains how to mount media if unavailable and offers no scan", async () => {
  vi.mocked(collectionApi.options).mockResolvedValue({
    ...options,
    available: false,
  });
  customRender(<Folders />);
  await screen.findByText("MEDIA_DIR");
  expect(
    screen.queryByRole("button", { name: "Scan folder" }),
  ).not.toBeInTheDocument();
  expect(collectionApi.status).not.toHaveBeenCalled();
});

it("uses the table when a folder has no artwork and allows an explicit switch", async () => {
  vi.mocked(collectionApi.status).mockResolvedValue({
    ...result,
    items: result.items.slice(1),
  });
  customRender(<Folders />);
  await screen.findByText("Borealis.mkv");
  expect(screen.getByRole("button", { name: "Table" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await userEvent.click(screen.getByRole("button", { name: "Posters" }));
  expect(screen.getByRole("link", { name: "Borealis" })).toBeInTheDocument();
});

it("saves a profiled library, shows wanted languages, and forgets it only on confirmation", async () => {
  const user = userEvent.setup();
  const library = {
    id: "movies",
    name: "Feature films",
    folder: "",
    hours: 24,
    embedded: true,
    recursive: true,
    profileId: 7,
  };
  const save = vi
    .spyOn(collectionApi, "saveLibrary")
    .mockImplementation(async () => {
      vi.mocked(collectionApi.options).mockResolvedValue({
        ...options,
        libraries: [library],
      });
      return { id: library.id };
    });
  const rescan = vi.spyOn(collectionApi, "rescan").mockResolvedValue(undefined);
  const remove = vi
    .spyOn(collectionApi, "removeLibrary")
    .mockImplementation(async () => {
      vi.mocked(collectionApi.options).mockResolvedValue(options);
    });
  vi.mocked(collectionApi.status).mockImplementation(async (id) =>
    id
      ? {
          ...result,
          profileId: 7,
          items: [
            {
              ...empty,
              title: "Navigator",
              kind: "movie",
              year: 2026,
              path: "Navigator.2026.mp4",
              embedded: ["en"],
              wanted: ["sl:hi"],
            },
          ],
        }
      : { status: "idle" },
  );
  customRender(<Folders />);
  await user.click(await screen.findByRole("button", { name: "Add library" }));
  await user.type(
    screen.getByRole("textbox", { name: /Library name/ }),
    library.name,
  );
  await user.click(screen.getByRole("combobox", { name: "Subtitle profile" }));
  await user.click(
    await screen.findByRole("option", { hidden: true, name: "Bilingual" }),
  );
  await user.click(screen.getByRole("combobox", { name: "Rescan" }));
  await user.click(
    await screen.findByRole("option", { hidden: true, name: "Daily" }),
  );
  await user.click(screen.getByRole("button", { name: "Save and scan" }));
  await screen.findByText("Wanted · Slovenian SDH");
  expect(save.mock.calls[0][0]).toEqual({ ...library, id: undefined });
  expect(rescan).toHaveBeenCalledWith(library.id);
  expect(
    screen.getByRole("link", { name: "Navigator (2026)" }),
  ).toHaveAttribute("href", expect.stringContaining("library=movies"));
  expect(
    screen.getByRole("combobox", { name: "Subtitle language" }),
  ).toHaveValue("Library profile");
  await user.click(screen.getByRole("radio", { name: "Missing" }));
  expect(screen.getByText("Navigator.2026.mp4")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Edit library" }));
  await user.click(
    await screen.findByRole("button", { name: "Remove library" }),
  );
  expect(remove).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Remove" }));
  await screen.findByRole("button", { name: "Scan folder" });
  expect(remove).toHaveBeenCalledWith("movies");
});
