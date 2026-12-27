import { createMemoryRouter, RouterProvider } from "react-router";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { AllProviders } from "@/providers";
import { rawRender, screen } from "@/tests";
import { Advanced } from "./components/Advanced";
import SettingsCategory from "./Category";
import { categories } from "./navigation";

vi.mock("@/apis/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/apis/hooks")>()),
  useSystemSettings: () => ({
    data: { general: { use_sonarr: true, use_plex: true } },
  }),
}));

const mount = (url: string) => {
  const router = createMemoryRouter(
    categories.map((category) => ({
      path: "/settings/" + category.path,
      element: <SettingsCategory category={category} />,
      children: category.pages.map((page) => ({
        path: page.path,
        element: (
          <Advanced>
            <input aria-label="Timeout" />
          </Advanced>
        ),
      })),
    })),
    { initialEntries: [url] },
  );
  return rawRender(
    <AllProviders>
      <RouterProvider router={router} />
    </AllProviders>,
  );
};

const toggle = () => screen.getByRole("switch", { name: "Show Advanced" });
beforeEach(() => localStorage.removeItem("sublexarr-settings-show-advanced"));

it("labels enabled servers and navigates to the selected section", async () => {
  mount("/settings/library/sonarr/");
  expect(screen.getByRole("link", { name: "Sonarr, enabled" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getByRole("link", { name: "Plex, enabled" })).toHaveAttribute(
    "href",
    "/settings/library/plex",
  );
  for (const name of ["Radarr", "Jellyfin"]) {
    await userEvent.click(screen.getByRole("link", { name }));
    expect(screen.getByRole("link", { name })).toHaveAttribute(
      "aria-current",
      "page",
    );
  }
  expect(screen.getByRole("link", { name: "Scan a folder" })).toHaveAttribute(
    "href",
    "/folders",
  );
});

it.each(categories)(
  "lists $label sections in both modes and keeps draft values",
  async (category) => {
    mount("/settings/" + category.path + "/" + category.pages[0].path);
    expect(toggle()).not.toBeChecked();
    for (const page of category.pages) {
      expect(
        !!screen.queryByRole("link", { name: new RegExp("^" + page.label) }),
      ).toBe(!page.advanced);
    }
    const input = screen.getByLabelText("Timeout");
    expect(input).not.toBeVisible();
    await userEvent.click(toggle());
    await userEvent.type(input, "42");
    for (const page of category.pages) {
      expect(
        screen.getByRole("link", { name: new RegExp("^" + page.label) }),
      ).toHaveAttribute("href", "/settings/" + category.path + "/" + page.path);
    }
    await userEvent.click(toggle());
    expect(input).not.toBeVisible();
    await userEvent.click(toggle());
    expect(input).toHaveValue("42");
  },
);

it("remembers the switch when a different category is opened", async () => {
  const first = mount("/settings/system/general");
  await userEvent.click(toggle());
  first.unmount();
  mount("/settings/providers/subtitles");
  expect(toggle()).toBeChecked();
  expect(screen.getByRole("link", { name: "Protection" })).toBeInTheDocument();
});

it("temporarily exposes a search match without changing the saved preference", async () => {
  mount("/settings/system/general?advanced=1");
  expect(toggle()).toBeChecked();
  expect(screen.getByLabelText("Timeout")).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "Appearance" }));
  expect(toggle()).not.toBeChecked();
  expect(screen.getByLabelText("Timeout")).not.toBeVisible();
});

it("allows a direct link to an advanced section without hiding its form", () => {
  mount("/settings/providers/metadata/");
  expect(screen.getByRole("link", { name: "Metadata" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getByLabelText("Timeout")).toBeVisible();
});
