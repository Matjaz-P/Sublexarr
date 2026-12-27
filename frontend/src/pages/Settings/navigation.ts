import type { ComponentType } from "react";
import {
  faClock,
  faClosedCaptioning,
  faCloudArrowDown,
  faFilm,
  faLanguage,
  faSliders,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";

export interface SettingsPage {
  path: string;
  label: string;
  load: () => Promise<{ default: ComponentType }>;
  keywords: string;
  advancedKeywords?: string;
  advanced?: boolean;
  status?: "use_sonarr" | "use_radarr" | "use_plex" | "use_jellyfin";
}

export interface Category {
  path: string;
  label: string;
  icon: IconDefinition;
  description: string;
  pages: SettingsPage[];
}

// Keep the sidebar, sections, search directory and lazy routes in sync.
export const categories: Category[] = [
  {
    path: "library",
    label: "Library",
    icon: faFilm,
    description: "Connect a media server or scan your own folders.",
    pages: [
      {
        path: "sonarr",
        label: "Sonarr",
        status: "use_sonarr",
        load: () => import("./Sonarr"),
        keywords:
          "series shows server connection host port api key ssl base url path mappings monitored",
        advancedKeywords: "timeout tags excluded sync deferred curl",
      },
      {
        path: "radarr",
        label: "Radarr",
        status: "use_radarr",
        load: () => import("./Radarr"),
        keywords:
          "movies films server connection host port api key ssl base url path mappings monitored",
        advancedKeywords: "timeout tags excluded sync deferred curl",
      },
      {
        path: "plex",
        label: "Plex",
        status: "use_plex",
        load: () => import("./Plex"),
        keywords: "refresh library server webhook",
      },
      {
        path: "jellyfin",
        label: "Jellyfin",
        status: "use_jellyfin",
        load: () => import("./Jellyfin"),
        keywords: "refresh library server api key",
      },
    ],
  },
  {
    path: "subtitles",
    label: "Subtitles",
    icon: faClosedCaptioning,
    description: "Choose your languages, profiles and file locations.",
    pages: [
      {
        path: "languages",
        label: "Languages",
        load: () => import("./Languages/General"),
        keywords: "enabled selection audio",
        advancedKeywords: "file naming embedded tracks unknown undefined",
      },
      {
        path: "profiles",
        label: "Profiles",
        load: () => import("./Languages/Profiles"),
        keywords:
          "language automatic wanted rules required languages defaults forced hearing impaired translate ai",
        advancedKeywords: "tags must contain exclude auto translate first",
      },
      {
        path: "files",
        label: "Files",
        load: () => import("./Subtitles/Files"),
        keywords:
          "location naming folder format srt embedded desired languages",
        advancedKeywords:
          "pgs vobsub ass ssa ocr parser ignore chmod permissions encoding utf region suffix strm",
      },
      {
        path: "mappings",
        label: "Language mappings",
        load: () => import("./Languages/Mappings"),
        keywords: "variants region equivalent",
        advanced: true,
      },
    ],
  },
  {
    path: "providers",
    label: "Providers",
    icon: faCloudArrowDown,
    description: "Choose where to search for and download subtitles.",
    pages: [
      {
        path: "subtitles",
        label: "Download sources",
        load: () => import("./Providers/Subtitles"),
        keywords: "subtitles search opensubtitles add account",
      },
      {
        path: "protection",
        label: "Protection",
        load: () => import("./Providers/Protection"),
        keywords: "captcha anti-captcha",
        advanced: true,
      },
      {
        path: "metadata",
        label: "Metadata",
        load: () => import("./Providers/Metadata"),
        keywords: "metadata providers",
        advanced: true,
      },
      {
        path: "advanced",
        label: "Connection options",
        load: () => import("./Providers/Advanced"),
        keywords: "ssl certificate validation advanced",
        advanced: true,
      },
    ],
  },
  {
    path: "ai",
    label: "AI Integration",
    icon: faLanguage,
    description: "Choose a translation provider, model and API key.",
    pages: [
      {
        path: "provider",
        label: "Translation provider",
        load: () => import("./Providers/Translation"),
        keywords:
          "gemini google translate lingarr openai claude api key fallback model target language translator",
        advancedKeywords:
          "batch timeout score quota limit attribution credits info",
      },
    ],
  },
  {
    path: "automation",
    label: "Automation",
    icon: faClock,
    description: "Schedule searches, upgrades and notifications.",
    pages: [
      {
        path: "search",
        label: "Search & upgrades",
        load: () => import("./Subtitles/Search"),
        keywords: "missing upgrade subtitles",
        advancedKeywords: "minimum score matching performance optimization",
      },
      {
        path: "scheduler",
        label: "Schedules",
        load: () => import("./Scheduler"),
        keywords: "scheduling search frequency",
        advancedKeywords: "index disk scan sync cache ffprobe",
      },
      {
        path: "notifications",
        label: "Notifications",
        load: () => import("./Notifications"),
        keywords: "alerts apprise",
        advancedKeywords: "silent manual actions missing",
      },
      {
        path: "processing",
        label: "Subtitle processing",
        load: () => import("./SubtitleProcessing"),
        keywords: "timing sync whisper cleanup ffsubsync post processing",
        advanced: true,
      },
    ],
  },
  {
    path: "system",
    label: "System",
    icon: faSliders,
    description: "Manage access, appearance and backups.",
    pages: [
      {
        path: "general",
        label: "Access & security",
        load: () => import("./General"),
        keywords:
          "application password login authentication username api key instance name",
        advancedKeywords:
          "jobs proxy port network host cors webhook authentication trusted networks iframe base url",
      },
      {
        path: "ui",
        label: "Appearance",
        load: () => import("./UI"),
        keywords: "ui theme tour page size",
        advancedKeywords: "live badge display",
      },
      {
        path: "backups",
        label: "Backups",
        load: () => import("./Scheduler/Backups"),
        keywords: "schedule restore backup folder frequency retention database",
      },
      {
        path: "maintenance",
        label: "Maintenance",
        load: () => import("./Maintenance"),
        keywords: "debug logging logs",
        advanced: true,
      },
    ],
  },
];

export const settingsAliases: Record<string, string> = {
  sonarr: "library/sonarr",
  radarr: "library/radarr",
  plex: "library/plex",
  jellyfin: "library/jellyfin",
  integrations: "library/plex",
  "integrations/sonarr": "library/sonarr",
  "integrations/radarr": "library/radarr",
  "integrations/plex": "library/plex",
  "integrations/jellyfin": "library/jellyfin",
  languages: "subtitles/languages",
  "languages/general": "subtitles/languages",
  "languages/profiles": "subtitles/profiles",
  "languages/mappings": "subtitles/mappings",
  "subtitles/general": "subtitles/files",
  "subtitles/search": "automation/search",
  "subtitles/processing": "automation/processing",
  "subtitles/translation": "ai/provider",
  "providers/translation": "ai/provider",
  notifications: "automation/notifications",
  scheduler: "automation/scheduler",
  "application/scheduler": "automation/scheduler",
  application: "system/general",
  general: "system/general",
  ui: "system/ui",
  maintenance: "system/maintenance",
  "application/general": "system/general",
  "application/ui": "system/ui",
  "application/maintenance": "system/maintenance",
};
