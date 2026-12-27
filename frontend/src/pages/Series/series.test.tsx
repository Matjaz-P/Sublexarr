import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it } from "vitest";
import { customRender, screen } from "@/tests";
import server from "@/tests/mocks/node";
import SeriesView from ".";

describe("Series page", () => {
  beforeEach(() => {
    window.localStorage.clear();
    server.use(
      http.get("/api/series", () => {
        return HttpResponse.json({
          data: [
            {
              title: "Test title",
              profileId: 1,
              poster: "/images/series/MediaCover/1/poster.jpg",
              sonarrSeriesId: 1,
              episodeFileCount: 10,
              episodeMissingCount: 2,
            },
          ],
          total: 1,
        });
      }),
      http.get("/api/series/tags", () => {
        return HttpResponse.json({ data: [] });
      }),
    );
  });

  it("shows library artwork and subtitle status by default", async () => {
    customRender(<SeriesView />);
    const poster = await screen.findByRole("img", { name: "Test title" });
    expect(poster).toHaveAttribute(
      "src",
      "/images/series/MediaCover/1/poster.jpg",
    );
    expect(screen.getByRole("link", { name: "Test title" })).toHaveAttribute(
      "href",
      "/series/1",
    );
    expect(
      screen.getByRole("link", { name: "Test title" }),
    ).toHaveAccessibleDescription("2 wanted · 10 episodes");
  });
});
