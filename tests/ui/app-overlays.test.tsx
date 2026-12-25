/** What sits above every screen: Christmas decorations when switched on, and remote support once the page is idle. */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthenticatedAppOverlays } from "@/app/AuthenticatedAppOverlays";
import { ThemeProvider } from "@/components/ThemeProvider";
import { renderPage } from "./pageHarness";

const overlays = (enabled: boolean) =>
  renderPage(
    <ThemeProvider>
      <AuthenticatedAppOverlays />
    </ThemeProvider>,
    {
      route: "/",
      api: (api) => {
        api.get("/api/seasonal/christmas-mode", { enabled });
        api.get("/api/remote-support/current-pending", null);
      },
    }
  );

/** A page header of the given size, which holds the Christmas scene when it is large enough. */
function topBar(slot: string, width: number, height: number) {
  const bar = document.createElement("header");
  bar.dataset.slot = slot;
  vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, width, height));
  document.body.append(bar);
  return bar;
}
afterEach(() => {
  document.querySelectorAll("header").forEach((bar) => bar.remove());
  vi.restoreAllMocks();
});

describe("screen overlays", () => {
  it("decorates the visible header when Christmas mode is on", async () => {
    const hidden = topBar("app-top-bar", 0, 0);
    const visible = topBar("pos-top-bar", 900, 60);
    overlays(true);
    expect(visible).toContainElement(await screen.findByTestId("christmas-atmosphere"));
    expect(hidden).toBeEmptyDOMElement();
    // The page is marked in an effect, just after the scene appears.
    await waitFor(() => expect(document.documentElement.dataset.christmasMode).toBe("on"));
  });

  it("leaves the screen alone when it is off", async () => {
    topBar("app-top-bar", 900, 60);
    const page = overlays(false);
    await waitFor(() => expect(page.api.callsTo("GET", /christmas/)).toHaveLength(1));
    expect(screen.queryByTestId("christmas-atmosphere")).not.toBeInTheDocument();
    expect(document.documentElement.dataset.christmasMode).toBeUndefined();
  });
});
