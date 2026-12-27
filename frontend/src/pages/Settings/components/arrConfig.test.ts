import { describe, expect, it, vi } from "vitest";
import { readArrApiKey } from "./arrConfig";

const config = (xml: string) => new File([xml], "config.xml");

describe("Sonarr and Radarr config import", () => {
  it("extracts a trimmed API key and ignores unrelated configuration", async () => {
    const file = config(`<?xml version="1.0"?>
      <Config>
        <Port>8989</Port>
        <ApiKey>  sample-key  </ApiKey>
        <PostgresPassword>ignored</PostgresPassword>
      </Config>`);
    expect(await readArrApiKey(file)).toBe("sample-key");
  });

  it.each([
    "<Other><ApiKey>wrong-format</ApiKey></Other>",
    "<Config><ApiKey>incomplete</ApiKey></Other>",
    "<Config/>",
    "<Config><ApiKey> </ApiKey></Config>",
    "<Config><ApiKey>one</ApiKey><ApiKey>two</ApiKey></Config>",
    "<Config><Nested><ApiKey>nested</ApiKey></Nested></Config>",
    "<Config><ApiKey><Value>nested</Value></ApiKey></Config>",
    "<Config><ApiKey>multiple\nlines</ApiKey></Config>",
  ])("rejects malformed or ambiguous configuration %s", async (xml) => {
    expect(await readArrApiKey(config(xml))).toBeNull();
  });

  it("rejects document types and entity declarations before parsing", async () => {
    const parse = vi.spyOn(DOMParser.prototype, "parseFromString");
    try {
      for (const prefix of ["<!DOCTYPE Config>", '<!ENTITY key "sample">']) {
        const file = config(
          prefix + "<Config><ApiKey>sample</ApiKey></Config>",
        );
        expect(await readArrApiKey(file)).toBeNull();
      }
      expect(parse).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }
  });

  it("rejects oversized files before reading them", async () => {
    const file = config(" ".repeat(64 * 1024 + 1));
    const read = vi.spyOn(file, "text");
    expect(await readArrApiKey(file)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});
