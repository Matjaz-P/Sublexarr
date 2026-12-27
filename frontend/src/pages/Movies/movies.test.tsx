import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it } from "vitest";
import { customRender, screen } from "@/tests";
import server from "@/tests/mocks/node";
import MovieView from ".";

describe("Movies page", () => {
  beforeEach(() => {
    window.localStorage.clear();
    server.use(
      http.get("/api/movies", () => {
        return HttpResponse.json({
          data: [
            {
              title: "Test title",
              profileId: 1,
              poster: "/images/movies/MediaCover/1/poster.jpg",
              radarrId: 1,
              missing_subtitles: [],
            },
          ],
          total: 1,
        });
      }),
      http.get("/api/movies/tags", () => {
        return HttpResponse.json({ data: [] });
      }),
    );
  });

  it("shows library artwork and subtitle status by default", async () => {
    customRender(<MovieView />);
    const poster = await screen.findByRole("img", { name: "Test title" });
    expect(poster).toHaveAttribute(
      "src",
      "/images/movies/MediaCover/1/poster.jpg",
    );
    expect(screen.getByRole("link", { name: "Test title" })).toHaveAttribute(
      "href",
      "/movies/1",
    );
    expect(
      screen.getByRole("link", { name: "Test title" }),
    ).toHaveAccessibleDescription("Complete");
  });
});
