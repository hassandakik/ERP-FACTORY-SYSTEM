/** Watching a user's screen: the frames, the tab being watched, and what is shown when the feed breaks. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import type { ScreenFeedBinaryFrame } from "@/lib/screen-feed-binary-transport";
import * as transport from "@/lib/screen-feed-binary-transport";
import { RemoteSupportWatchDialog } from "@/pages/settings/RemoteSupportWatchDialog";
import { readViewport } from "@/pages/settings/groupConsecutiveActivity";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const frames = new Set<(frame: ScreenFeedBinaryFrame) => void>();
const statuses = new Set<(message: Record<string, unknown>) => void>();
let bound: unknown[] = [];

beforeEach(() => {
  bound = [];
  vi.spyOn(transport, "sendScreenFeedControlMessage").mockImplementation((message) => {
    bound.push(message);
    return true;
  });
  vi.spyOn(transport, "subscribeScreenFeedBinaryFrames").mockImplementation((listener) => {
    frames.add(listener);
    return () => frames.delete(listener);
  });
  vi.spyOn(transport, "subscribeScreenFeedTransportStatus").mockImplementation((listener) => {
    statuses.add(listener);
    return () => statuses.delete(listener);
  });
  let next = 0;
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => `blob:frame-${++next}`, revokeObjectURL: vi.fn() }));
});
afterEach(() => {
  frames.clear();
  statuses.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const status = (message: Record<string, unknown>) => act(() => statuses.forEach((listener) => listener(message)));

const tab = { userId: "u7", username: "maya", companyId: 1, firstSeenAt: 1 };
function open(options: RenderPageOptions = {}) {
  const onClose = vi.fn();
  const page = renderPage(<RemoteSupportWatchDialog userId="u7" username="maya" onClose={onClose} />, {
    role: "Developer",
    ...options,
    api: (api) => {
      api.get("/api/screen-feed/capabilities", { flags: { screenFeedEnabled: true } });
      api.get("/api/screen-feed/control/tabs/u7", {
        tabs: [
          { ...tab, tabId: "older", route: "/vouchers", lastSeenAt: 1 },
          { ...tab, tabId: "newer", route: "/vouchers", lastSeenAt: 9 },
        ],
      });
      api.get("/api/user-presence/u7", { lastSeen: "2026-05-01T08:00:00Z" });
      api.get("/api/user-presence/u7/activity", [
        { id: 1, route: "/vouchers", occurredAt: "2026-05-01T08:00:00Z" },
        { id: 2, route: "/vouchers", occurredAt: "2026-05-01T08:01:00Z" },
        { id: 3, route: "/customers", occurredAt: "not a date" },
      ]);
      options.api?.(api);
    },
  });
  return { page, onClose };
}

describe("watching a screen", () => {
  it("follows the most recent tab, and switches to another", async () => {
    const { page, onClose } = open();
    await waitFor(() =>
      expect(bound).toContainEqual({ type: "screen-feed:viewer-bind", userId: "u7", tabId: "newer" })
    );
    const activity = within(await screen.findByTestId("screen-feed-activity-list"));
    expect(await activity.findByText("×2")).toBeInTheDocument();
    expect(activity.getByText("—")).toBeInTheDocument();
    status({ type: "screen-feed:viewer-bound", userId: "u7", tabId: "newer" });
    expect(screen.getByTestId("screen-feed-connection-badge")).toHaveTextContent("Connected");
    bound = [];
    await page.user.click(screen.getAllByTestId("button-select-remote-tab")[1]);
    expect(bound).toContainEqual({ type: "screen-feed:viewer-bind", userId: "u7", tabId: "older" });
    bound = [];
    await page.user.selectOptions(screen.getByTestId("select-remote-support-tab"), "newer");
    status({ type: "screen-feed-transport-ready" });
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(bound).toHaveLength(3);
    await page.user.click(screen.getByRole("button", { name: "Close viewer" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows frames of the watched tab only, and recovers from a break", async () => {
    const { page } = open();
    await waitFor(() => expect(frames.size).toBe(1));
    const send = (tabId: string, metadata: Record<string, unknown> = {}) =>
      act(() =>
        frames.forEach((listener) =>
          listener({
            header: { type: "screen-feed:frame", userId: "u7", tabId, capturedAt: "2026-05-01T08:00:00Z", metadata },
            jpeg: new Uint8Array([1, 2, 3]),
          })
        )
      );
    send("older");
    expect(screen.queryByTestId("img-screen-feed")).toBeNull();
    expect(screen.getByTestId("button-fullscreen-feed")).toBeDisabled();
    send("newer", {
      viewport: { width: 800, height: 600, scrollX: 0, scrollY: 5, visualScale: 1 },
      capture: { source: "fallback", failureReason: "Canvas tainted", durationMs: 4 },
    });
    const image = screen.getByTestId("img-screen-feed");
    expect(image).toHaveAttribute("src", "blob:frame-1");
    expect(image).toHaveAttribute("data-frame-viewport-width", "800");
    expect(screen.getByTestId("screen-feed-capture-failure")).toHaveTextContent("Canvas tainted · capture");
    send("newer");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:frame-1");
    expect(screen.queryByTestId("screen-feed-capture-failure")).toBeNull();
    await page.user.click(screen.getByTestId("button-feed-actual"));
    expect(image).toHaveClass("max-w-none");
    await page.user.click(screen.getByTestId("button-feed-fit"));
    expect(image).toHaveClass("object-contain");
    status({ type: "screen-feed-transport-disconnected" });
    expect(screen.getByRole("alert")).toHaveTextContent("Live connection interrupted. Reconnecting…");
    status({ type: "screen-feed:error" });
    expect(screen.getByRole("alert")).toHaveTextContent("Live connection interrupted.");
    status({ type: "screen-feed:error", message: "Viewer refused" });
    expect(screen.getByRole("alert")).toHaveTextContent("Viewer refused");
    send("newer");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("waits when the user has no open tab", async () => {
    open({
      api: (api) => {
        api.get("/api/screen-feed/control/tabs/u7", {});
        api.get("/api/user-presence/u7/activity", null);
      },
    });
    expect(await screen.findByText("Waiting for an active ERP tab…")).toBeInTheDocument();
    expect(screen.getByText("No history yet.")).toBeInTheDocument();
    expect(bound).toEqual([]);
  });

  it("says when the feed is switched off, but still tries when that is unknown", async () => {
    const { page, onClose } = open({
      api: (api) => api.get("/api/screen-feed/capabilities", { flags: { screenFeedEnabled: false } }),
    });
    expect(await screen.findByText("Remote screen feed is disabled.")).toBeInTheDocument();
    await page.user.click(screen.getAllByRole("button", { name: "Close" })[0]);
    expect(onClose).toHaveBeenCalled();
    page.unmount();
    open({ api: (api) => api.get("/api/screen-feed/capabilities", respond(500, {})) });
    expect(await screen.findByTestId("dialog-watch-user", undefined, { timeout: 4000 })).toBeInTheDocument();
  });

  it.each([null, "800x600", { width: 800 }])("ignores an unreadable window size: %j", (value) => {
    expect(readViewport(value)).toBeNull();
  });
});
