import { http, HttpResponse } from "msw/http";
import { expect, it } from "vitest";
import { customRender, screen } from "@/tests";
import server from "@/tests/mocks/node";
import { TrackDetails } from "./InspectTracks";

const inspect = (issue: string | null, statuses: string[]) => {
  server.use(
    http.get("/api/subtitles/inspect/episode/7", () =>
      HttpResponse.json({
        path: "/media/episode.mkv",
        issue,
        tracks: statuses.map((status, index) => ({
          index,
          status,
          language: status === "unknown" ? "Unknown" : "English",
          codec: status === "filtered" ? "pgssub" : "subrip",
          filter: status === "filtered" ? "PGS" : null,
          source: status === "indexed" ? "label" : "tag",
          bitmap: status === "filtered",
          forced: status === "indexed",
          sdh: status === "hidden",
        })),
      }),
    ),
  );
  customRender(<TrackDetails id={7} type="episode" />);
};

it("distinguishes hidden, unindexed and filtered tracks", async () => {
  inspect(null, ["indexed", "filtered", "hidden", "pending", "unknown"]);
  expect(await screen.findByText(/Ignore Embedded PGS/)).toBeInTheDocument();
  expect(screen.getByText(/Show all tracks/)).toBeInTheDocument();
  expect(screen.getByText(/Run Scan Disk to add/)).toBeInTheDocument();
  expect(screen.getByText("From label")).toBeInTheDocument();
  expect(screen.getByText("Forced")).toBeInTheDocument();
  expect(screen.getByText("SDH")).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Embedded subtitle settings" }),
  ).toHaveAttribute(
    "href",
    expect.stringMatching(/settings\/subtitles\/files\?advanced=1$/),
  );
  expect(
    screen.getByRole("link", { name: "Unknown language settings" }),
  ).toHaveAttribute(
    "href",
    expect.stringMatching(/settings\/subtitles\/languages\?advanced=1$/),
  );
});

it("shows embedded streams even with indexing off", async () => {
  inspect("disabled", ["disabled"]);
  expect(await screen.findByRole("alert")).toHaveTextContent(/indexing is off/);
  expect(screen.getByText("English")).toBeInTheDocument();
  expect(screen.queryByText("Indexed")).not.toBeInTheDocument();
});
