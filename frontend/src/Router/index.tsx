import {
  ComponentType,
  FunctionComponent,
  lazy,
  useMemo,
  useState,
} from "react";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import {
  faClock,
  faCogs,
  faExclamationTriangle,
  faFileExcel,
  faFilm,
  faFolderOpen,
  faLaptop,
  faPlay,
} from "@fortawesome/free-solid-svg-icons";
import { useBadges } from "@/apis/hooks";
import { useEnabledStatus } from "@/apis/hooks/site";
import App from "@/App";
import { Lazy } from "@/components/async";
import Authentication from "@/pages/Authentication";
import NotFound from "@/pages/errors/NotFound";
import SettingsCategory from "@/pages/Settings/Category";
import { categories, settingsAliases } from "@/pages/Settings/navigation";
import { Environment } from "@/utilities";
import Redirector from "./Redirector";
import { RouterNames } from "./RouterNames";
import { CustomRouteObject } from "./type";
import { RouterItemContext } from "./useRouteItems";

// Defer the page code while retaining lightweight navigation and tab layouts.
const page = (load: () => Promise<{ default: ComponentType }>) => {
  const Screen = lazy(load);
  return (
    <Lazy>
      <Screen />
    </Lazy>
  );
};

const BlacklistMoviesView = page(() => import("@/pages/Blacklist/Movies"));
const BlacklistSeriesView = page(() => import("@/pages/Blacklist/Series"));
const Episodes = page(() => import("@/pages/Episodes"));
const MoviesHistoryView = page(() => import("@/pages/History/Movies"));
const SeriesHistoryView = page(() => import("@/pages/History/Series"));
const FoldersView = page(() => import("@/pages/Folders"));
const MovieView = page(() => import("@/pages/Movies"));
const MovieDetailView = page(() => import("@/pages/Movies/Details"));
const SeriesView = page(() => import("@/pages/Series"));
const SystemAnnouncementsView = page(
  () => import("@/pages/System/Announcements"),
);
const SystemBackupsView = page(() => import("@/pages/System/Backups"));
const SystemLogsView = page(() => import("@/pages/System/Logs"));
const SystemProvidersView = page(() => import("@/pages/System/Providers"));
const SystemReleasesView = page(() => import("@/pages/System/Releases"));
const SystemTasksView = page(() => import("@/pages/System/Tasks"));
const WantedMoviesView = page(() => import("@/pages/Wanted/Movies"));
const WantedSeriesView = page(() => import("@/pages/Wanted/Series"));
const SettingsOverview = page(() => import("@/pages/Settings/Overview"));
const SettingsSetup = page(() => import("@/pages/Settings/Setup"));
const settingsRoutes: CustomRouteObject[] = [
  ...categories.map((category) => ({
    path: category.path,
    name: category.label,
    element: <SettingsCategory category={category} />,
    children: [
      {
        index: true as const,
        element: <Navigate to={category.pages[0].path} replace />,
      },
      ...category.pages.map((tab) => ({
        path: tab.path,
        name: tab.label,
        hidden: true,
        element: page(tab.load),
      })),
    ],
  })),
  ...Object.entries(settingsAliases).map(([path, target]) => ({
    path,
    hidden: true,
    element: <Navigate to={"/settings/" + target} replace />,
  })),
];
const searchExample =
  import.meta.env.VITE_SUBLEXARR_SAMPLE === "true"
    ? [
        {
          path: "sample-search",
          hidden: true,
          element: page(() => import("@/pages/SampleSearch")),
        },
      ]
    : [];

const HistoryStats = lazy(
  () => import("@/pages/History/Statistics/HistoryStats"),
);
const SystemStatusView = lazy(() => import("@/pages/System/Status"));

const useRoutes = (): CustomRouteObject[] => {
  const { data } = useBadges();
  const { sonarr, radarr } = useEnabledStatus();

  return useMemo(
    () => [
      {
        path: "/",
        element: <App></App>,
        children: [
          {
            index: true,
            element: <Redirector></Redirector>,
          },
          ...searchExample,
          {
            icon: faPlay,
            name: "Series",
            path: "series",
            badge: data?.sonarr_signalr,
            hidden: !sonarr,
            children: [
              {
                index: true,
                element: SeriesView,
              },
              {
                path: ":id",
                element: Episodes,
              },
            ],
          },
          {
            icon: faFilm,
            name: "Movies",
            path: "movies",
            badge: data?.radarr_signalr,
            hidden: !radarr,
            children: [
              {
                index: true,
                element: MovieView,
              },
              {
                path: ":id",
                element: MovieDetailView,
              },
            ],
          },
          {
            icon: faFolderOpen,
            name: "Folders",
            path: "folders",
            element: FoldersView,
          },
          {
            icon: faClock,
            name: "History",
            path: "history",
            hidden: !sonarr && !radarr,
            children: [
              {
                path: "series",
                name: "Episodes",
                hidden: !sonarr,
                element: SeriesHistoryView,
              },
              {
                path: "movies",
                name: "Movies",
                hidden: !radarr,
                element: MoviesHistoryView,
              },
              {
                path: "stats",
                name: "Statistics",
                element: (
                  <Lazy>
                    <HistoryStats></HistoryStats>
                  </Lazy>
                ),
              },
            ],
          },
          {
            icon: faExclamationTriangle,
            name: "Wanted",
            path: "wanted",
            hidden: !sonarr && !radarr,
            children: [
              {
                name: "Episodes",
                path: "series",
                badge: data?.episodes,
                hidden: !sonarr,
                element: WantedSeriesView,
              },
              {
                name: "Movies",
                path: "movies",
                badge: data?.movies,
                hidden: !radarr,
                element: WantedMoviesView,
              },
            ],
          },
          {
            icon: faFileExcel,
            name: "Blacklist",
            path: "blacklist",
            hidden: !sonarr && !radarr,
            children: [
              {
                path: "series",
                name: "Episodes",
                hidden: !sonarr,
                element: BlacklistSeriesView,
              },
              {
                path: "movies",
                name: "Movies",
                hidden: !radarr,
                element: BlacklistMoviesView,
              },
            ],
          },
          {
            icon: faCogs,
            name: "Settings",
            path: "settings",
            children: [
              { index: true, element: <Navigate to="overview" replace /> },
              { path: "overview", name: "Overview", element: SettingsOverview },
              {
                path: "setup",
                name: "Guided setup",
                hidden: true,
                element: SettingsSetup,
              },
              ...settingsRoutes,
            ],
          },
          {
            icon: faLaptop,
            name: "System tools",
            path: "system",
            children: [
              {
                path: "tasks",
                name: "Tasks",
                element: SystemTasksView,
              },
              {
                path: "logs",
                name: "Logs",
                element: SystemLogsView,
              },
              {
                path: "providers",
                name: "Providers",
                badge: data?.providers,
                element: SystemProvidersView,
              },
              {
                path: "backup",
                name: "Backups",
                element: SystemBackupsView,
              },
              {
                path: "status",
                name: "Status",
                badge: data?.status,
                element: (
                  <Lazy>
                    <SystemStatusView></SystemStatusView>
                  </Lazy>
                ),
              },
              {
                path: "releases",
                name: "Releases",
                element: SystemReleasesView,
              },
              {
                path: "announcements",
                name: "Announcements",
                badge: data?.announcements,
                element: SystemAnnouncementsView,
              },
            ],
          },
          {
            path: "*",
            hidden: true,
            element: <NotFound></NotFound>,
          },
        ],
      },
      {
        path: RouterNames.Auth,
        hidden: true,
        element: <Authentication></Authentication>,
      },
    ],
    [
      data?.episodes,
      data?.movies,
      data?.providers,
      data?.sonarr_signalr,
      data?.radarr_signalr,
      data?.announcements,
      data?.status,
      radarr,
      sonarr,
    ],
  );
};

export const Router: FunctionComponent = () => {
  const routes = useRoutes();

  // Badges and service visibility change independently of the route tree.
  // Keep the router alive so a background refresh never resets an open page.
  const [router] = useState(() =>
    createBrowserRouter(routes, { basename: Environment.baseUrl }),
  );

  return (
    <RouterItemContext.Provider value={routes}>
      <RouterProvider router={router}></RouterProvider>
    </RouterItemContext.Provider>
  );
};
