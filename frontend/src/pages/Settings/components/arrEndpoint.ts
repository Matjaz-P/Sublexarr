export type Manager = "radarr" | "sonarr";
type Changes = Record<string, unknown>;

const splitAddress = (value: string) => {
  // URL.port drops explicit ports 80/443. Keep them distinct from an omitted
  // port, which means "use the separate Port field".
  const parts =
    /^(?:(https?):\/\/)?(\[[\da-f:.]+\]|[\w.-]+)(?::(\d+))?(\/.*)?$/i.exec(
      value,
    );
  if (!parts) return null;
  const [, scheme, ip, port, path] = parts;
  try {
    const parsed = new URL(`http://${ip}`);
    if (parsed.hostname !== ip.toLowerCase() && !ip.startsWith("["))
      return null;
  } catch {
    return null;
  }
  return {
    ip,
    port: port ? Number(port) : undefined,
    ssl: scheme ? scheme.toLowerCase() === "https" : undefined,
    path: path?.replace(/^\/+|\/+$/g, ""),
  };
};

export const arrConnection = (
  category: Manager,
  settings: Settings | null,
  changes: Changes,
) => {
  const saved = settings?.[category];
  const prefix = `settings-${category}-`;
  const value = <K extends "ip" | "port" | "ssl" | "base_url" | "apikey">(
    key: K,
  ) =>
    (changes[prefix + key] ?? saved?.[key]) as Settings[Manager][K] | undefined;
  const address = splitAddress(value("ip")?.trim() ?? "");
  if (!address) {
    return {
      error:
        "Enter a hostname, IP address or HTTP(S) URL without credentials or a query string.",
    };
  }
  const { ip } = address;
  const port = address.port ?? value("port");
  const ssl = address.ssl ?? value("ssl") ?? false;
  if (!port || !Number.isInteger(port) || port < 1 || port > 65535) {
    return { error: "Use a port between 1 and 65535." };
  }
  const rawBase = (value("base_url") ?? "").trim().replace(/^\/+|\/+$/g, "");
  const isURL = /^https?:/i.test(rawBase);
  // Older versions collapsed "//" to "/" while saving Base URL.
  const duplicate = isURL
    ? splitAddress(rawBase.replace(/^(https?):\/(?!\/)/i, "$1://"))
    : null;
  if (
    isURL &&
    (!duplicate ||
      duplicate.ip.toLowerCase() !== ip.toLowerCase() ||
      (duplicate.port !== undefined && duplicate.port !== port) ||
      duplicate.ssl !== ssl ||
      (address.path && duplicate.path && address.path !== duplicate.path))
  ) {
    return {
      error:
        "Base URL points to a different server or path. Clear it or enter just the proxy path.",
    };
  }
  const base = (
    address.path ?? (duplicate ? (duplicate.path ?? "") : rawBase)
  ).replace(/\/{2,}/g, "/");
  if (
    /[\s?#@:\\%]/.test(base) ||
    base.split("/").some((part) => part === "." || part === "..")
  ) {
    return {
      error:
        "Base URL should contain only the proxy path, such as /media/radarr.",
    };
  }

  const apikey = (value("apikey") ?? "").trim();
  const protocol = ssl ? "https" : "http";
  const path = `${ip}:${port}/${base ? base + "/" : ""}`;
  return { ip, port, ssl, base, apikey, protocol, path };
};

// Derive the probe and the submitted fields from the same endpoint, even
// when the user submits with Enter before the Address field loses focus.
export const prepareArrSettings =
  (category: Manager) => (settings: Settings, changes: Changes) => {
    const prefix = `settings-${category}-`;
    const enabled =
      changes[`settings-general-use_${category}`] ??
      settings.general[`use_${category}`];
    const result = { ...changes };
    const connection = arrConnection(category, settings, changes);
    const fields = ["ip", "port", "ssl", "base_url", "apikey"] as const;
    if (!enabled) {
      // Disabling a manager must always be possible, even with an invalid draft.
      for (const field of fields) delete result[prefix + field];
      return result;
    }
    if (connection.error || !connection.apikey) return null;
    const values = { ...connection, base_url: "/" + connection.base };
    for (const field of fields) {
      const original = settings[category][field];
      if (
        field === "base_url" &&
        (original ?? "") === "" &&
        values.base_url === "/" &&
        !(prefix + field in changes)
      )
        continue;
      if (values[field] !== original) result[prefix + field] = values[field];
      else delete result[prefix + field];
    }
    return result;
  };

export const failureMessage = (code: number, service: string) => {
  if (code === 401 || code === 403)
    return `${service} denied access. Check its API key.`;
  if (code === 404 || code === 200)
    return `No ${service} API found. Check the port and Base URL.`;
  if (code >= 300 && code < 400)
    return "The server redirected the request. Check SSL and Base URL.";
  return `Could not reach ${service}. Check the address, port and SSL. In Docker, use the service name or host IP.`;
};
