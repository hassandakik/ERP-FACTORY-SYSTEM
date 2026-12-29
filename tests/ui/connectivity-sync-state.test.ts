import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  appendSyncLog: vi.fn(async () => undefined),
  getGlobalSyncState: vi.fn(async (): Promise<{ lastSyncedAt: number } | undefined> => ({ lastSyncedAt: 42 })),
}));
vi.mock("@/lib/db", () => mocks);

import { loadInitialSyncState, logConnectivityChange } from "@/contexts/connectivitySyncState";

const fetchSpy = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchSpy);
});

describe("connectivity sync state", () => {
  it("logs and syncs when the connection returns, without calling the server itself", async () => {
    const triggerSync = vi.fn();
    logConnectivityChange(true, "poll", triggerSync);
    await vi.waitFor(() => expect(mocks.appendSyncLog).toHaveBeenCalledWith("online", "Connection restored (poll)"));
    expect(triggerSync).toHaveBeenCalledOnce();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("only logs when the connection is lost", async () => {
    const triggerSync = vi.fn();
    logConnectivityChange(false, "browser", triggerSync);
    await vi.waitFor(() => expect(mocks.appendSyncLog).toHaveBeenCalledWith("offline", "Connection lost (browser)"));
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it("restores the last sync time while mounted, without reserving label numbers", async () => {
    const setLastSyncedAt = vi.fn();
    loadInitialSyncState({ current: true }, setLastSyncedAt);
    await vi.waitFor(() => expect(setLastSyncedAt).toHaveBeenCalledWith(42));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("ignores the stored time after unmount", async () => {
    const setLastSyncedAt = vi.fn();
    loadInitialSyncState({ current: false }, setLastSyncedAt);
    await vi.waitFor(() => expect(mocks.getGlobalSyncState).toHaveBeenCalled());
    await Promise.resolve();
    expect(setLastSyncedAt).not.toHaveBeenCalled();
  });
});
