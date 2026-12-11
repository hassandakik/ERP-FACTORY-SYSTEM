/**
 * The stock-allocation route poll must not outlive the page.
 *
 * The module starts a once-a-second route poll when it is imported. In CI a
 * test environment was torn down while that interval was still pending, and
 * the next tick read `window.location` after `window` was gone, failing the
 * whole frontend job with "window is not defined". This replays that race
 * deterministically with fake timers.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

describe("v5 allocation route poll after the page is gone", () => {
  beforeAll(async () => {
    vi.useFakeTimers();
    window.history.replaceState({}, "", "/factory/stock-allocation-v5");
    // Importing installs the fetch/history hooks and starts the route poll.
    await import("../../client/src/lib/v5AllocationPaginationClient");
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("starts a route poll while the page exists", () => {
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
  });

  it("does not throw, and stops polling, once window is torn down", () => {
    const before = vi.getTimerCount();
    vi.stubGlobal("window", undefined);
    expect(() => vi.advanceTimersByTime(3000)).not.toThrow();
    // The poll cleared itself instead of ticking forever.
    expect(vi.getTimerCount()).toBe(before - 1);
  });
});
