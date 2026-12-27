import client from "./client";

type UrlTestResponse =
  | {
      status: true;
      version: string;
      code: number;
    }
  | {
      status: false;
      error: string;
      code: number;
    };

class RequestUtils {
  async urlTest(protocol: string, url: string, { apikey }: { apikey: string }) {
    // The usual X-API-KEY authenticates Sublexarr. Keep the manager key
    // separate and out of both servers' access URLs.
    const headers = { "X-Arr-Api-Key": apikey };
    const options = { headers, timeout: 8000 };
    const status = (path: string) =>
      client.axios.get<UrlTestResponse>(
        `../test/${protocol}/${url}${path}/system/status`,
        options,
      );
    const { data } = await status("api/v3");
    // Only fall back for an absent API route or a non-API landing page.
    if (!data.status && (data.code === 404 || data.code === 200)) {
      return (await status("api")).data;
    }
    return data;
  }

  async providerUrlTest(protocol: string, url: string, params?: unknown) {
    const result = await client.axios.get<UrlTestResponse>(
      `../test/${protocol}/${url}status`,
      { params },
    );
    const { data } = result;
    if (data.status && data.version) {
      return data;
    }
    return result.data;
  }
}

const requestUtils = new RequestUtils();
export default requestUtils;

export const buildListParams = (
  params: Parameter.ListQuery,
): Record<string, unknown> => {
  const { start, length, sortBy, sortOrder, filters } = params;
  const result: Record<string, unknown> = { start, length };

  if (sortBy) {
    result.sort_by = sortBy;
  }
  if (sortOrder) {
    result.sort_order = sortOrder;
  }
  if (filters) {
    if (filters.monitored !== undefined) {
      result.monitored = filters.monitored ? "true" : "false";
    }
    if (filters.missing !== undefined) {
      result.missing = filters.missing ? "true" : "false";
    }
    if (filters.ended !== undefined) {
      result.ended = filters.ended ? "true" : "false";
    }
    if (filters.profileId !== undefined) {
      // 0 means "items without a languages profile"
      result.profileid = filters.profileId === 0 ? "none" : filters.profileId;
    }
    if (filters.audioLanguage !== undefined) {
      result.audio_language = filters.audioLanguage;
    }
    if (filters.tags && filters.tags.length > 0) {
      result.tags = filters.tags;
    }
  }

  return result;
};
