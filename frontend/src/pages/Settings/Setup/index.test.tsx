import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import api from "@/apis/raw";
import { customRender, screen } from "@/tests";
import Setup from "./index";

const save = vi.fn();
const settings = {
  general: { use_radarr: false, use_sonarr: false, use_embedded_subs: true },
  radarr: { ip: "radarr", port: 7878, apikey: "test-key", ssl: false },
  sonarr: { ip: "sonarr", port: 8989, apikey: "", ssl: false },
};

vi.mock("@/apis/hooks", async (original) => ({
  ...(await original<typeof import("@/apis/hooks")>()),
  useSystemSettings: () => ({ data: settings }),
  useSettingsMutation: () => ({ mutateAsync: save }),
  useLanguages: () => ({ data: [{ code2: "en", name: "English" }] }),
}));

it("only saves a verified manager and reviewed preset after explicit confirmation", async () => {
  const user = userEvent.setup();
  const test = vi
    .spyOn(api.utils, "urlTest")
    .mockResolvedValueOnce({
      status: false,
      code: 401,
      error: "sensitive diagnostic",
    })
    .mockResolvedValueOnce({ status: true, code: 200, version: "5.1" });
  customRender(<Setup />);
  const button = (name: string | RegExp) =>
    screen.getByRole("button", { name });
  await user.click(button(/Radarr.*Sync movies/));
  await user.type(
    screen.getByLabelText("Radarr server URL"),
    "https://radarr:9443/media",
  );
  await user.click(button("Test and continue"));
  expect(await screen.findByText(/Radarr denied access/)).toBeInTheDocument();
  expect(screen.queryByText(/sensitive diagnostic/)).not.toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
  await user.click(button("Test and continue"));
  expect(test).toHaveBeenLastCalledWith("https", "radarr:9443/media/", {
    apikey: "test-key",
  });
  await user.click(await screen.findByPlaceholderText("Choose languages"));
  await user.click(
    screen.getByRole("option", { name: "English", hidden: true }),
  );
  await user.keyboard("{Escape}");
  await user.click(screen.getByLabelText("Open translation first"));
  await user.click(button("Continue"));
  expect(save).not.toHaveBeenCalled();
  expect(screen.queryByDisplayValue("test-key")).not.toBeInTheDocument();
  await user.click(button("Save setup"));
  expect(await screen.findByText("Library settings saved")).toBeInTheDocument();
  expect(save).toHaveBeenCalledWith({
    "setup-managers": ["radarr"],
    "setup-languages": ["en"],
    "setup-preset": "standard",
    "setup-assign": false,
    "setup-translate": true,
    "setup-embedded": true,
    "settings-radarr-ip": "radarr",
    "settings-radarr-port": 9443,
    "settings-radarr-apikey": "test-key",
    "settings-radarr-ssl": true,
    "settings-radarr-base_url": "/media",
  });
  test.mockRestore();
});
