import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, render, renderHook } from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useMobilePerformanceLifecycle } from "@/hooks/use-mobile-performance-lifecycle";
import {
  getBrowserConnectionProfile,
  getConnectivityPollDelay,
  getQueueRefreshDelay,
  runWhenIdle,
} from "@/lib/mobilePerformance";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const connectivity = vi.hoisted(() => ({
  ping: vi.fn(async () => true),
  counts: vi.fn(async () => ({ pending: 0, failed: 0, conflicts: 0 })),
}));
vi.mock("@/lib/featureFlags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/featureFlags")>()),
  OFFLINE_MODE_ENABLED: true,
  SHOW_BROWSER_OFFLINE_CONTROLS: true,
}));
vi.mock("@/contexts/ConnectivityContextHelpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/ConnectivityContextHelpers")>()),
  pingServer: connectivity.ping,
}));
vi.mock("@/contexts/offlineQueueCounts", () => ({ loadOfflineQueueCounts: connectivity.counts }));
vi.mock("@/contexts/connectivitySyncState", () => ({
  loadInitialSyncState: vi.fn(),
  logConnectivityChange: vi.fn(),
}));

function setConnection(connection: { effectiveType?: string; saveData?: boolean } | undefined) {
  Object.defineProperty(navigator, "connection", { configurable: true, value: connection });
}
function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  Object.defineProperty(document, "hidden", { configurable: true, value: state === "hidden" });
}

afterEach(() => {
  connectivity.ping.mockClear();
  connectivity.counts.mockClear();
  setConnection(undefined);
  setVisibility("visible");
  vi.useRealTimers();
});

/** Phase 10 contract for phone performance and offline behaviour, checked by calling the code. */
describe("Mobile responsiveness Phase 10 performance and offline behavior", () => {
  it("reads the browser connection profile and treats 2g and data saver as slow", () => {
    setConnection(undefined);
    expect(getBrowserConnectionProfile()).toEqual({ saveData: false, effectiveType: "unknown", slowConnection: false });
    setConnection({ effectiveType: "slow-2g" });
    expect(getBrowserConnectionProfile().slowConnection).toBe(true);
    setConnection({ effectiveType: "2g" });
    expect(getBrowserConnectionProfile().slowConnection).toBe(true);
    setConnection({ effectiveType: "4g", saveData: true });
    expect(getBrowserConnectionProfile().slowConnection).toBe(true);
    setConnection({ effectiveType: "4g" });
    expect(getBrowserConnectionProfile().slowConnection).toBe(false);
  });

  it("stretches connectivity polling when the tab is hidden or the network is slow", () => {
    setConnection({ effectiveType: "4g" });
    expect(getConnectivityPollDelay({ isOnline: true, visible: true })).toBe(60_000);
    expect(getConnectivityPollDelay({ isOnline: true, visible: false })).toBe(5 * 60_000);
    expect(getConnectivityPollDelay({ isOnline: false, visible: false })).toBe(2 * 60_000);
    setConnection({ effectiveType: "2g" });
    expect(getConnectivityPollDelay({ isOnline: true, visible: true })).toBe(2 * 60_000);
    expect(getQueueRefreshDelay(true)).toBe(2 * 60_000);
    expect(getQueueRefreshDelay(false)).toBe(5 * 60_000);
    setConnection({ effectiveType: "4g" });
    expect(getQueueRefreshDelay(true)).toBe(60_000);
  });

  it("runs idle work later and lets it be cancelled", () => {
    vi.useFakeTimers();
    const callback = vi.fn();
    const cancel = runWhenIdle(callback, 50);
    expect(callback).not.toHaveBeenCalled();
    cancel();
    vi.advanceTimersByTime(5_000);
    expect(callback).not.toHaveBeenCalled();
    runWhenIdle(callback, 50);
    vi.advanceTimersByTime(5_000);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("connects visibility, online state and the connection profile to the document and TanStack Query", () => {
    setConnection({ effectiveType: "2g", saveData: true });
    const visible = vi.fn();
    const hidden = vi.fn();
    window.addEventListener("erp:app-visible", visible);
    window.addEventListener("erp:app-hidden", hidden);
    const setFocused = vi.spyOn(focusManager, "setFocused");

    const { unmount } = renderHook(() => useMobilePerformanceLifecycle());
    const root = document.documentElement;
    expect(root.dataset.saveData).toBe("true");
    expect(root.dataset.slowConnection).toBe("true");
    expect(root.dataset.effectiveConnection).toBe("2g");
    expect(root.dataset.appVisibility).toBe("visible");

    act(() => {
      setVisibility("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(root.dataset.appVisibility).toBe("hidden");
    expect(hidden).toHaveBeenCalled();
    expect(setFocused).toHaveBeenLastCalledWith(false);

    act(() => {
      setVisibility("visible");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(root.dataset.appVisibility).toBe("visible");
    expect(visible).toHaveBeenCalled();
    expect(setFocused).toHaveBeenLastCalledWith(true);

    unmount();
    window.removeEventListener("erp:app-visible", visible);
    window.removeEventListener("erp:app-hidden", hidden);
    setFocused.mockRestore();
  });

  it("schedules connectivity work adaptively instead of on fixed intervals", async () => {
    vi.useFakeTimers();
    setConnection({ effectiveType: "4g" });
    const { ConnectivityProvider } = await import("@/contexts/ConnectivityContext");
    const { unmount } = render(
      <ConnectivityProvider>
        <span />
      </ConnectivityProvider>
    );
    const settle = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

    // Both run once at start, then follow the adaptive delays (60 s on a fast,
    // visible tab), never the old 15-second interval.
    await settle(0);
    expect([connectivity.ping.mock.calls.length, connectivity.counts.mock.calls.length]).toEqual([1, 1]);
    await settle(59_000);
    expect([connectivity.ping.mock.calls.length, connectivity.counts.mock.calls.length]).toEqual([1, 1]);
    await settle(1_000);
    expect([connectivity.ping.mock.calls.length, connectivity.counts.mock.calls.length]).toEqual([2, 2]);

    // A hidden, healthy tab does not wake the radio for the health check.
    setVisibility("hidden");
    await settle(5 * 60_000);
    expect(connectivity.ping.mock.calls.length).toBe(2);

    // Coming back to the app (now on a slow network) re-checks and refreshes
    // the queue at once.
    setConnection({ effectiveType: "2g" });
    setVisibility("visible");
    const countsBefore = connectivity.counts.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event("erp:app-visible"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(connectivity.ping.mock.calls.length).toBe(3);
    expect(connectivity.counts.mock.calls.length).toBe(countsBefore + 1);

    // On a slow network the next health check waits two minutes.
    await settle(60_000);
    expect(connectivity.ping.mock.calls.length).toBe(3);
    await settle(60_000);
    expect(connectivity.ping.mock.calls.length).toBe(4);
    unmount();
  });

  // The service worker's versioned caches, navigation preload and network-only
  // API requests are exercised in tests/service-worker-lifecycle.test.ts.

  it("pauses hidden-tab animations and honours data saver in the performance stylesheet", () => {
    const css = source("client/src/styles/mobile-performance.css");
    expect(css).toContain('data-app-visibility="hidden"');
    expect(css).toContain("animation-play-state: paused");
    expect(css).toContain('data-save-data="true"');
    expect(css).toContain('data-slow-connection="true"');
  });
});
