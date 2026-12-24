/** What sits above every screen: Christmas decorations when switched on, and remote support once the page is idle. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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

describe("screen overlays", () => {
  it("decorates every screen when Christmas mode is on", async () => {
    overlays(true);
    expect(await screen.findByTestId("christmas-atmosphere")).toBeInTheDocument();
    expect(document.documentElement.dataset.christmasMode).toBe("on");
  });

  it("leaves the screen alone when it is off", async () => {
    const page = overlays(false);
    await waitFor(() => expect(page.api.callsTo("GET", /christmas/)).toHaveLength(1));
    expect(screen.queryByTestId("christmas-atmosphere")).not.toBeInTheDocument();
    expect(document.documentElement.dataset.christmasMode).toBeUndefined();
  });
});
