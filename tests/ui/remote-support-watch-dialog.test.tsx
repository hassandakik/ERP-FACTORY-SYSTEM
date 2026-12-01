/**
 * The Remote Support viewer gate, exercised: it reads the watcher-readable
 * capabilities endpoint (never the admin runtime), refuses to open when screen
 * feed is disabled, opens the unified viewer in fast mode when enabled, and
 * still opens the viewer if capabilities cannot be read. The Active Users list
 * opens this viewer for the chosen user.
 */
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  capabilities: { flags: { screenFeedEnabled: true, fastScreenFeed: true } } as unknown,
  fail: false,
  apiRequest: vi.fn(),
  viewerProps: [] as Array<Record<string, unknown>>,
}));
mocks.apiRequest.mockImplementation(async () => {
  if (mocks.fail) throw new Error("503");
  return { json: async () => mocks.capabilities };
});
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/pages/settings/useScreenFeedDialogState", () => ({
  useScreenFeedDialogState: (props: Record<string, unknown>) => {
    mocks.viewerProps.push(props);
    return {
      ...props,
      tabs: [],
      groupedActivity: [],
      presence: null,
      frame: null,
      captureFailure: null,
      connected: true,
      displayMode: "fit",
      error: null,
      selectedTab: null,
      selectedTabId: null,
      t: (text: string) => text,
      fmtTime: () => "",
      bindViewer: vi.fn(),
      openNativeFullscreen: vi.fn(),
      refetchTabs: vi.fn(),
      setDisplayMode: vi.fn(),
      setSelectedTabId: vi.fn(),
      tabListRef: { current: null },
      viewerSurfaceRef: { current: null },
    };
  },
}));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
}));
vi.mock("@/pages/settings/ScreenFeedDialogSection", () => ({
  ScreenFeedDialogSection: ({ username }: { username: string }) => (
    <div data-testid="screen-feed-viewer">{username}</div>
  ),
}));

import { RemoteSupportWatchDialog } from "@/pages/settings/RemoteSupportWatchDialog";

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <RemoteSupportWatchDialog userId="u7" username="cashier" onClose={vi.fn()} />
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  mocks.viewerProps.length = 0;
  mocks.fail = false;
  mocks.apiRequest.mockClear();
});

describe("Remote Support viewer gate", () => {
  it("opens the unified viewer in fast mode from the watcher capabilities endpoint", async () => {
    mocks.capabilities = { flags: { screenFeedEnabled: true, fastScreenFeed: true } };
    mount();
    expect(await screen.findByTestId("screen-feed-viewer")).toHaveTextContent("cashier");
    expect(mocks.viewerProps.at(-1)).toMatchObject({ userId: "u7", fastMode: true });
    expect(mocks.apiRequest.mock.calls.map(([method, url]) => `${method} ${url}`)).toEqual([
      "GET /api/screen-feed/capabilities",
    ]);
  });

  it("refuses to open while screen feed is disabled", async () => {
    mocks.capabilities = { flags: { screenFeedEnabled: false } };
    mount();
    expect(
      await screen.findByText("Enable screen feed in Remote Support settings before opening a viewer.")
    ).toBeInTheDocument();
    expect(screen.queryByTestId("screen-feed-viewer")).not.toBeInTheDocument();
  });

  it("still opens the viewer when capabilities cannot be read", async () => {
    mocks.fail = true;
    mount();
    await waitFor(() => expect(screen.getByTestId("screen-feed-viewer")).toBeInTheDocument());
    expect(mocks.viewerProps.at(-1)?.fastMode).toBeUndefined();
  });
});
