import client from "./client";

export interface FolderOptions {
  available: boolean;
  canProbe: boolean;
  root: string;
  libraries?: FolderLibrary[];
  folders: string[];
  languages: Record<string, string>;
}

export interface ScanOptions {
  folder: string;
  recursive: boolean;
  embedded: boolean;
  profileId?: number | null;
}

export interface FolderLibrary extends ScanOptions {
  id: string;
  name: string;
  hours: number;
}

export interface FolderTrack {
  language: string;
  format: string;
  embedded: boolean;
  hi: boolean;
  forced: boolean;
  partial: boolean;
  name: string;
}

export interface FolderPreview {
  token: string;
  filename: string;
  sample: string;
  cues: number;
  exists: boolean;
  writable: boolean;
}

export interface FolderResult {
  provider: string;
  release: string;
  score: number | null;
  hi: boolean;
  forced: boolean;
  token: string;
}

interface FolderAction {
  scanId: string;
  index: number;
  action: "search" | "download" | "upload" | "convert" | "sync" | "translate";
  language: string;
  kind?: "movie" | "episode";
  token?: string;
  text?: string;
  format?: string;
  hi?: boolean;
  forced?: boolean;
  track?: number;
  target?: string;
  service?: string;
}

interface FolderJob {
  status: string;
  progress: number;
  total: number;
  preview?: FolderPreview;
}

export interface FolderItem {
  title: string;
  kind?: "movie" | "episode";
  year?: number;
  season?: number;
  episode?: number;
  tracks?: FolderTrack[];
  wanted?: string[];
  writable?: boolean;
  ambiguous?: boolean;
  path: string;
  sidecars: string[];
  embedded: string[];
  issue: string | null;
  poster: boolean;
}

export type ScanState =
  | { status: "idle" | "cancelled" }
  | { status: "error"; message: string }
  | (ScanOptions & {
      status: "scanning";
      id: string;
      checked: number;
      total: number;
    })
  | (ScanOptions & {
      status: "complete";
      id: string;
      items: FolderItem[];
      warnings: number;
      completed?: string;
      profileName?: string;
      preferTranslation?: boolean;
    });

const endpoint = "/files/collection";
export const collectionApi = {
  async options() {
    return (await client.axios.get<FolderOptions>(endpoint + "/options")).data;
  },
  async status(library?: string) {
    return (
      await client.axios.get<ScanState>(endpoint, { params: { library } })
    ).data;
  },
  async start(options: ScanOptions) {
    await client.axios.post(endpoint, options);
  },
  async rescan(library: string) {
    await client.axios.post(endpoint, {}, { params: { library } });
  },
  async stop(id: string, library?: string) {
    await client.axios.delete(endpoint, { params: { id, library } });
  },
  async saveLibrary(input: Omit<FolderLibrary, "id"> & { id?: string }) {
    return (
      await client.axios.post<{ id: string }>(endpoint + "/libraries", input)
    ).data;
  },
  async removeLibrary(id: string) {
    await client.axios.delete(endpoint + "/libraries", { params: { id } });
  },
  async action(input: FolderAction) {
    return (
      await client.axios.post<{
        results?: FolderResult[];
        preview?: FolderPreview;
        job?: number;
      }>(endpoint + "/actions", input, { timeout: 120000 })
    ).data;
  },
  async job(id: number) {
    return (await client.axios.get<FolderJob>(endpoint + "/jobs/" + id)).data;
  },
  async save(token: string) {
    await client.axios.post(endpoint + "/output", { token });
  },
  async exportFile(preview: FolderPreview) {
    const response = await client.axios.post<Blob>(
      endpoint + "/export",
      { token: preview.token },
      { responseType: "blob" },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(response.data);
    link.download = preview.filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  },
};
