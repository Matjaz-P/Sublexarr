import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { customRender, screen } from "@/tests";
import Overview from "./Overview";

vi.mock("@/apis/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/apis/hooks")>()),
  useSystemSettings: () => ({
    data: {
      general: {
        instance_name: "Sublexarr",
        enabled_providers: [],
        subfolder: "current",
      },
      translator: {
        translator_type: "gemini",
        preferred_target: "sl",
        gemini_keys: [],
      },
    },
  }),
  useLanguages: () => ({
    data: [{ code2: "sl", name: "Slovenian", enabled: true }],
  }),
  useLanguageProfiles: () => ({ data: [] }),
}));

it("links to real setup pages and lets people find advanced options by task", async () => {
  customRender(<Overview />);
  expect(screen.getByText("Set up Sonarr").closest("a")).toHaveAttribute(
    "href",
    "/settings/library/sonarr",
  );
  expect(screen.getByText(/Google Gemini · Slovenian/)).toBeInTheDocument();
  const search = screen.getByRole("textbox", { name: "Find a setting" });
  await userEvent.type(search, "gemini");
  expect(screen.getByText("1 matching page")).toBeInTheDocument();
  expect(screen.getByText("AI translation").closest("a")).toHaveAttribute(
    "href",
    "/settings/providers/translation",
  );
  await userEvent.clear(search);
  await userEvent.type(search, "proxy");
  expect(
    screen.getByText("Application and security").closest("a"),
  ).toHaveAttribute("href", "/settings/application/general");
});

it("offers the desktop workflow without requiring a connected media service", async () => {
  customRender(<Overview />);
  const toggle = screen.getByRole("button", { name: "Use a folder instead" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText(/Open Sublexarr-Organizer.exe/)).toBeInTheDocument();
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
});
