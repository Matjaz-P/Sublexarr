import { ReactElement } from "react";
import { createBrowserRouter } from "react-router";
import { vi } from "vitest";
import { useBadges } from "@/apis/hooks";
import { useEnabledStatus } from "@/apis/hooks/site";
import { rawRender } from "@/tests";
import { Router } from "./index";
import { CustomRouteObject } from "./type";

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>();
  return {
    ...actual,
    createBrowserRouter: vi.fn(() => ({})),
    RouterProvider: () => null,
  };
});

vi.mock("@/apis/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/apis/hooks")>();
  return { ...actual, useBadges: vi.fn() };
});

vi.mock("@/apis/hooks/site", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/apis/hooks/site")>();
  return { ...actual, useEnabledStatus: vi.fn() };
});

const mockedCreateBrowserRouter = vi.mocked(createBrowserRouter);
const mockedUseBadges = vi.mocked(useBadges);
const mockedUseEnabledStatus = vi.mocked(useEnabledStatus);

const getSettingsRoutes = (): CustomRouteObject[] => {
  mockedUseBadges.mockReturnValue({ data: undefined } as ReturnType<
    typeof useBadges
  >);
  mockedUseEnabledStatus.mockReturnValue({ sonarr: true, radarr: true });

  rawRender(<Router />);

  const routes = mockedCreateBrowserRouter.mock.calls.at(-1)?.[0] as
    CustomRouteObject[] | undefined;
  const root = routes?.find((route) => route.path === "/");
  const settings = root?.children?.find((route) => route.path === "settings");

  if (!settings?.children) {
    throw new Error("Settings routes were not created");
  }

  return settings.children;
};

const getRedirectTarget = (route: CustomRouteObject): string | undefined =>
  (route.element as ReactElement<{ to?: string }> | undefined)?.props.to;

describe("Settings routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps the active router when the number of wanted subtitles changes", () => {
    mockedUseBadges.mockReturnValue({ data: { movies: 3 } } as ReturnType<
      typeof useBadges
    >);
    mockedUseEnabledStatus.mockReturnValue({ sonarr: true, radarr: true });
    const render = rawRender(<Router />);
    const before = mockedCreateBrowserRouter.mock.calls.length;
    mockedUseBadges.mockReturnValue({ data: { movies: 4 } } as ReturnType<
      typeof useBadges
    >);
    render.rerender(<Router />);
    expect(mockedCreateBrowserRouter).toHaveBeenCalledTimes(before);
  });

  it("offers the six categories and redirects their indexes to a usable first page", () => {
    const routes = getSettingsRoutes();
    expect(
      routes.filter((r) => r.name && !r.hidden).map((r) => r.name),
    ).toEqual([
      "Overview",
      "Library",
      "Subtitles",
      "Providers",
      "AI Integration",
      "Automation",
      "System",
    ]);
    for (const [path, target] of Object.entries({
      library: "sonarr",
      subtitles: "languages",
      providers: "subtitles",
      ai: "provider",
      automation: "search",
      system: "general",
    })) {
      const group = routes.find((route) => route.path === path);
      const index = group?.children?.find((route) => route.index);
      expect(index && getRedirectTarget(index)).toBe(target);
      expect(group?.children?.some((child) => child.path === target)).toBe(
        true,
      );
    }
  });

  it("retains former settings URLs without duplicating sidebar or search entries", () => {
    const routes = getSettingsRoutes();
    const aliases = routes.filter((route) => route.hidden && !route.name);
    const targets = Object.fromEntries(
      aliases.map((route) => [route.path, getRedirectTarget(route)]),
    );
    expect(targets).toMatchObject({
      sonarr: "/settings/library/sonarr",
      radarr: "/settings/library/radarr",
      plex: "/settings/library/plex",
      jellyfin: "/settings/library/jellyfin",
      "integrations/sonarr": "/settings/library/sonarr",
      "integrations/radarr": "/settings/library/radarr",
      "subtitles/general": "/settings/subtitles/files",
      "subtitles/translation": "/settings/ai/provider",
      "providers/translation": "/settings/ai/provider",
      "languages/profiles": "/settings/subtitles/profiles",
      "application/general": "/settings/system/general",
      "application/scheduler": "/settings/automation/scheduler",
      notifications: "/settings/automation/notifications",
    });
    for (const to of Object.values(targets)) {
      const [, , category, section] = String(to).split("/");
      expect(
        routes
          .find((r) => r.path === category)
          ?.children?.some((child) => child.path === section),
        String(to),
      ).toBe(true);
    }
  });
});
