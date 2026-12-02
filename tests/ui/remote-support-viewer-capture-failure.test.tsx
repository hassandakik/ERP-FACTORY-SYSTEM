/**
 * The Remote Support viewer shows a capture failure beaconed by the watched
 * tab over the screen-feed control channel (stage and sanitized reason), only
 * for the tab being viewed, and binds itself to that tab.
 */
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const transport = vi.hoisted(() => ({
  statusListeners: new Set<(message: Record<string, unknown>) => void>(),
  send: vi.fn(() => true),
}));
vi.mock("@/lib/screen-feed-binary-transport", () => ({
  sendScreenFeedControlMessage: transport.send,
  subscribeScreenFeedBinaryFrames: () => () => undefined,
  subscribeScreenFeedTransportStatus: (listener: (message: Record<string, unknown>) => void) => {
    transport.statusListeners.add(listener);
    return () => transport.statusListeners.delete(listener);
  },
}));
const api = vi.hoisted(() => ({
  request: vi.fn(async (_method: string, url: string) => ({
    json: async () => {
      if (url === "/api/screen-feed/capabilities") return { flags: { screenFeedEnabled: true, fastScreenFeed: true } };
      if (url.startsWith("/api/screen-feed/control/tabs/")) return { tabs: [{ tabId: "tab-1", lastSeenAt: 2 }] };
      return null;
    },
  })),
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: api.request,
}));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
}));
vi.mock("@/pages/settings/ScreenFeedDialogSection", () => ({ ScreenFeedDialogSection: () => null }));

import { RemoteSupportWatchDialog } from "@/pages/settings/RemoteSupportWatchDialog";

function emit(message: Record<string, unknown>) {
  act(() => transport.statusListeners.forEach((listener) => listener(message)));
}

afterEach(() => {
  cleanup();
  transport.statusListeners.clear();
  vi.clearAllMocks();
});

describe("Remote Support viewer capture failures", () => {
  it("binds to the watched tab and shows its beaconed capture failure", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RemoteSupportWatchDialog userId="u7" username="cashier" onClose={vi.fn()} />
      </QueryClientProvider>
    );
    await vi.waitFor(() =>
      expect(transport.send).toHaveBeenCalledWith({ type: "screen-feed:viewer-bind", userId: "u7", tabId: "tab-1" })
    );

    emit({ type: "screen-feed:failure", tabId: "tab-2", failure: { stage: "encode", reason: "Other tab" } });
    expect(screen.queryByTestId("screen-feed-capture-failure")).not.toBeInTheDocument();

    emit({ type: "screen-feed:failure", tabId: "tab-1", failure: { stage: "encode", reason: "Canvas tainted [url]" } });
    expect(screen.getByTestId("screen-feed-capture-failure")).toHaveTextContent(
      "Screen capture issue: Canvas tainted [url] · encode"
    );
  });
});
