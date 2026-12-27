// A typical Sonarr or Radarr config is a few KiB. Bound the read before parsing.
const MAX_CONFIG_BYTES = 64 * 1024;

export const readArrApiKey = async (file: File): Promise<string | null> => {
  if (file.size > MAX_CONFIG_BYTES) {
    return null;
  }

  const xml = await file.text();
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
    return null;
  }

  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const root = doc.documentElement;
  const keys = doc.getElementsByTagName("ApiKey");
  if (
    root?.tagName !== "Config" ||
    doc.querySelector("parsererror") ||
    keys.length !== 1 ||
    keys[0].parentElement !== root ||
    keys[0].childElementCount !== 0
  ) {
    return null;
  }

  // Only accept a single printable token suitable for an HTTP header.
  const key = keys[0].textContent.trim();
  return /^[!-~]{1,256}$/.test(key) ? key : null;
};
