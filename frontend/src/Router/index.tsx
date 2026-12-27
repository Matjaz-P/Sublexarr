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
  faLaptop,
  faPlay,
} from "@fortawesome/free-solid-svg-icons";
import { useBadges } from "@/apis/hooks";
import { useEnabledStatus } from "@/apis/hooks/site";
import App from "@/App";
import { Lazy } from "@/components/async";
import Authentication from "@/pages/Authentication";
import NotFound from "@/pages/errors/NotFound";
import SettingsApplicationView from "@/pages/Settings/Application";
import SettingsIntegrationsView from "@/pages/Settings/Integrations";
import SettingsLanguagesLayout from "@/pages/Settings/Languages/Layout";
import SettingsLibraryView from "@/pages/Settings/Library";
import SettingsProvidersLayout from "@/pages/Settings/Providers/Layout";
import SettingsSubtitlesLayout from "@/pages/Settings/Subtitles/Layout";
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
const MovieView = page(() => import("@/pages/Movies"));
const MovieDetailView = page(() => import("@/pages/Movies/Details"));
const SeriesView = page(() => import("@/pages/Series"));
const SettingsGeneralView = page(() => import("@/pages/Settings/General"));
const SettingsJellyfinView = page(() => import("@/pages/Settings/Jellyfin"));
const SettingsLanguagesGeneralView = page(
  () => import("@/pages/Settings/Languages/General"),
);
const SettingsLanguageMappingsView = page(
  () => import("@/pages/Settings/Languages/Mappings"),
);
const SettingsLanguageProfilesView = page(
  () => import("@/pages/Settings/Languages/Profiles"),
);
const SettingsMaintenanceView = page(
  () => import("@/pages/Settings/Maintenance"),
);
const SettingsNotificationsView = page(
  () => import("@/pages/Settings/Notifications"),
);
const SettingsPlexView = page(() => import("@/pages/Settings/Plex"));
const SettingsProvidersAdvancedView = page(
  () => import("@/pages/Settings/Providers/Advanced"),
);
const SettingsProvidersMetadataView = page(
  () => import("@/pages/Settings/Providers/Metadata"),
);
const SettingsProvidersProtectionView = page(
  () => import("@/pages/Settings/Providers/Protection"),
);
const SettingsProvidersSubtitlesView = page(
  () => import("@/pages/Settings/Providers/Subtitles"),
);
const SettingsProvidersTranslationView = page(
  () => import("@/pages/Settings/Providers/Translation"),
);
const SettingsRadarrView = page(() => import("@/pages/Settings/Radarr"));
const SettingsSchedulerView = page(() => import("@/pages/Settings/Scheduler"));
const SettingsSonarrView = page(() => import("@/pages/Settings/Sonarr"));
const SettingsSubtitleProcessingView = page(
  () => import("@/pages/Settings/SubtitleProcessing"),
);
const SettingsSubtitlesFilesView = page(
  () => import("@/pages/Settings/Subtitles/Files"),
);
const SettingsSubtitlesSearchView = page(
  () => import("@/pages/Settings/Subtitles/Search"),
);
const SettingsUIView = page(() => import("@/pages/Settings/UI"));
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
                path: "library",
                name: "Library",
                element: <SettingsLibraryView></SettingsLibraryView>,
                children: [
                  {
                    index: true,
                    element: <Navigate to="sonarr" replace></Navigate>,
                  },
                  {
                    path: "sonarr",
                    name: "Sonarr",
                    hidden: true,
                    element: SettingsSonarrView,
                  },
                  {
                    path: "radarr",
                    name: "Radarr",
                    hidden: true,
                    element: SettingsRadarrView,
                  },
                ],
              },
              {
                path: "integrations",
                name: "Integrations",
                element: <SettingsIntegrationsView></SettingsIntegrationsView>,
                children: [
                  {
                    index: true,
                    element: <Navigate to="plex" replace></Navigate>,
                  },
                  {
                    path: "plex",
                    name: "Plex",
                    hidden: true,
                    element: SettingsPlexView,
                  },
                  {
                    path: "jellyfin",
                    name: "Jellyfin",
                    hidden: true,
                    element: SettingsJellyfinView,
                  },
                  {
                    path: "sonarr",
                    hidden: true,
                    element: (
                      <Navigate
                        to="/settings/library/sonarr"
                        replace
                      ></Navigate>
                    ),
                  },
                  {
                    path: "radarr",
                    hidden: true,
                    element: (
                      <Navigate
                        to="/settings/library/radarr"
                        replace
                      ></Navigate>
                    ),
                  },
                ],
              },
              {
                path: "languages",
                name: "Languages",
                element: <SettingsLanguagesLayout></SettingsLanguagesLayout>,
                children: [
                  {
                    index: true,
                    element: <Navigate to="general" replace></Navigate>,
                  },
                  {
                    path: "general",
                    name: "Selection",
                    hidden: true,
                    element: SettingsLanguagesGeneralView,
                  },
                  {
                    path: "mappings",
                    name: "Mappings",
                    hidden: true,
                    element: SettingsLanguageMappingsView,
                  },
                  {
                    path: "profiles",
                    name: "Profiles",
                    hidden: true,
                    element: SettingsLanguageProfilesView,
                  },
                ],
              },
              {
                path: "providers",
                name: "Providers",
                element: <SettingsProvidersLayout></SettingsProvidersLayout>,
                children: [
                  {
                    index: true,
                    element: <Navigate to="subtitles" replace></Navigate>,
                  },
                  {
                    path: "subtitles",
                    name: "Subtitles",
                    hidden: true,
                    element: SettingsProvidersSubtitlesView,
                  },
                  {
                    path: "translation",
                    name: "Translation",
                    hidden: true,
                    element: SettingsProvidersTranslationView,
                  },
                  {
                    path: "protection",
                    name: "Protection",
                    hidden: true,
                    element: SettingsProvidersProtectionView,
                  },
                  {
                    path: "metadata",
                    name: "Metadata",
                    hidden: true,
                    element: SettingsProvidersMetadataView,
                  },
                  {
                    path: "advanced",
                    name: "Advanced",
                    hidden: true,
                    element: SettingsProvidersAdvancedView,
                  },
                ],
              },
              {
                path: "subtitles",
                name: "Subtitles",
                element: <SettingsSubtitlesLayout></SettingsSubtitlesLayout>,
                children: [
                  {
                    index: true,
                    element: <Navigate to="files" replace></Navigate>,
                  },
                  {
                    path: "files",
                    name: "Files",
                    hidden: true,
                    element: SettingsSubtitlesFilesView,
                  },
                  {
                    path: "search",
                    name: "Search",
                    hidden: true,
                    element: SettingsSubtitlesSearchView,
                  },
                  {
                    path: "processing",
                    name: "Processing",
                    hidden: true,
                    element: SettingsSubtitleProcessingView,
                  },
                  {
                    path: "general",
                    hidden: true,
                    element: (
                      <Navigate
                        to="/settings/subtitles/files"
                        replace
                      ></Navigate>
                    ),
                  },
                  {
                    path: "translation",
                    hidden: true,
                    element: (
                      <Navigate
                        to="/settings/providers/translation"
                        replace
                      ></Navigate>
                    ),
                  },
                ],
              },
              {
                path: "notifications",
                name: "Notifications",
                element: SettingsNotificationsView,
              },
              {
                path: "application",
                name: "Application",
                element: <SettingsApplicationView></SettingsApplicationView>,
                children: [
                  {
                    index: true,
                    element: <Navigate to="general" replace></Navigate>,
                  },
                  {
                    path: "general",
                    name: "General",
                    hidden: true,
                    element: SettingsGeneralView,
                  },
                  {
                    path: "ui",
                    name: "UI",
                    hidden: true,
                    element: SettingsUIView,
                  },
                  {
                    path: "scheduler",
                    name: "Scheduler",
                    hidden: true,
                    element: SettingsSchedulerView,
                  },
                  {
                    path: "maintenance",
                    name: "Maintenance",
                    hidden: true,
                    element: SettingsMaintenanceView,
                  },
                ],
              },
              {
                path: "sonarr",
                hidden: true,
                element: (
                  <Navigate to="/settings/library/sonarr" replace></Navigate>
                ),
              },
              {
                path: "radarr",
                hidden: true,
                element: (
                  <Navigate to="/settings/library/radarr" replace></Navigate>
                ),
              },
              {
                path: "plex",
                hidden: true,
                element: (
                  <Navigate to="/settings/integrations/plex" replace></Navigate>
                ),
              },
              {
                path: "jellyfin",
                hidden: true,
                element: (
                  <Navigate
                    to="/settings/integrations/jellyfin"
                    replace
                  ></Navigate>
                ),
              },
              {
                path: "general",
                hidden: true,
                element: (
                  <Navigate
                    to="/settings/application/general"
                    replace
                  ></Navigate>
                ),
              },
              {
                path: "ui",
                hidden: true,
                element: (
                  <Navigate to="/settings/application/ui" replace></Navigate>
                ),
              },
              {
                path: "scheduler",
                hidden: true,
                element: (
                  <Navigate
                    to="/settings/application/scheduler"
                    replace
                  ></Navigate>
                ),
              },
              {
                path: "maintenance",
                hidden: true,
                element: (
                  <Navigate
                    to="/settings/application/maintenance"
                    replace
                  ></Navigate>
                ),
              },
            ],
          },
          {
            icon: faLaptop,
            name: "System",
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
