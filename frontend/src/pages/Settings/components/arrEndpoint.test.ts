import { describe, expect, it } from "vitest";
import { arrConnection, prepareArrSettings } from "./arrEndpoint";

const settings = {
  general: { use_radarr: true },
  radarr: {
    ip: "radarr",
    port: 7878,
    ssl: false,
    apikey: "test-key",
    base_url: "/",
  },
} as Settings;

describe("manager connection fields", () => {
  it.each(["http://192.0.2.1", "/http:/192.0.2.1", "/http://192.0.2.1:7878/"])(
    "repairs duplicate %s using the separate port",
    (base) => {
      const saved = {
        ...settings,
        radarr: { ...settings.radarr, ip: "http://192.0.2.1", base_url: base },
      };
      expect(arrConnection("radarr", saved, {})).toMatchObject({
        protocol: "http",
        path: "192.0.2.1:7878/",
      });
      expect(prepareArrSettings("radarr")(saved, {})).toEqual({
        "settings-radarr-ip": "192.0.2.1",
        "settings-radarr-base_url": "/",
      });
    },
  );

  it.each([
    [
      "https://example.test:443/media/radarr/",
      "https",
      "example.test:443/media/radarr/",
    ],
    ["http://[::1]:80", "http", "[::1]:80/"],
    ["radarr:7879", "http", "radarr:7879/"],
    ["https://media.home/", "https", "media.home:7878/"],
    ["media_box", "http", "media_box:7878/"],
  ])("interprets %s correctly", (address, protocol, path) => {
    expect(
      arrConnection("radarr", settings, { "settings-radarr-ip": address }),
    ).toMatchObject({ protocol, path });
  });

  it.each([
    { ip: "http://http://radarr" },
    { ip: "https://username:secret@radarr" },
    { ip: "ftp://radarr" },
    { ip: "radarr:0" },
    { ip: "radarr:65536" },
    { ip: "radarr/?apikey=example" },
    { ip: "radarr/#movies" },
    { ip: "127.1" },
    { base_url: "https://wrong.test" },
    { base_url: "/media/../admin" },
    { base_url: "%2e%2e/other" },
    { port: 0 },
  ])("blocks invalid input for both Test and Save", (fields) => {
    const changes = Object.fromEntries(
      Object.entries(fields).map(([field, value]) => [
        "settings-radarr-" + field,
        value,
      ]),
    );
    expect(arrConnection("radarr", settings, changes).error).toBeTruthy();
    expect(prepareArrSettings("radarr")(settings, changes)).toBeNull();
    expect(
      prepareArrSettings("radarr")(settings, {
        ...changes,
        "settings-general-use_radarr": false,
      }),
    ).toEqual({ "settings-general-use_radarr": false });
  });
});
