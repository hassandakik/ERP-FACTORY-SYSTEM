import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadInitialSyncState, logConnectivityChange } from "@/contexts/connectivitySyncState";
import { db } from "@/lib/db";

const fetchSpy = vi.fn();

function storedSyncState(state: { lastSyncedAt: number } | undefined) {
  const first = vi.fn(async () => state);
  vi.spyOn(db.syncState, "where").mockReturnValue({ equals: () => ({ first }) } as never);
  return first;
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fetchSpy.mockReset();
});

describe("connectivity sync state", () => {
  it("logs and syncs when the connection returns, without calling the server itself", async () => {
    const add = vi.spyOn(db.syncLogs, "add").mockResolvedValue(1 as never);
    const triggerSync = vi.fn();
    logConnectivityChange(true, "poll", triggerSync);
    await vi.waitFor(() =>
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({ type: "online", message: "Connection restored (poll)" })
      )
    );
    expect(triggerSync).toHaveBeenCalledOnce();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("only logs when the connection is lost", async () => {
    const add = vi.spyOn(db.syncLogs, "add").mockResolvedValue(1 as never);
    const triggerSync = vi.fn();
    logConnectivityChange(false, "browser", triggerSync);
    await vi.waitFor(() =>
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({ type: "offline", message: "Connection lost (browser)" })
      )
    );
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it("restores the last sync time while mounted, without reserving label numbers", async () => {
    storedSyncState({ lastSyncedAt: 42 });
    const setLastSyncedAt = vi.fn();
    loadInitialSyncState({ current: true }, setLastSyncedAt);
    await vi.waitFor(() => expect(setLastSyncedAt).toHaveBeenCalledWith(42));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("ignores the stored time after unmount", async () => {
    const first = storedSyncState({ lastSyncedAt: 42 });
    const setLastSyncedAt = vi.fn();
    loadInitialSyncState({ current: false }, setLastSyncedAt);
    await vi.waitFor(() => expect(first).toHaveBeenCalled());
    await Promise.resolve();
    expect(setLastSyncedAt).not.toHaveBeenCalled();
  });
});
