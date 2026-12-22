/**
 * With browser offline mode built in, a sync run delivers the durable outbox
 * and then the operations saved in this browser, each confirmed by its own
 * receipt. Business reads are refreshed only after a verified receipt, a
 * cold-start (read-only) tab never delivers, and one run at a time reports its
 * progress on the `erp:sync` event.
 *
 * The build flags come from the environment, so the real modules are
 * re-imported with them set; the delivery functions are spied on their real
 * module namespaces.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

type SyncDetail = { syncing?: boolean; lastSyncedAt?: number; error?: string; conflictDetected?: boolean };

const delivered = { acknowledged: 0, conflicts: 0, rejected: 0, retried: 0, paused: false };
const browserSummary = { synced: 0, conflicts: 0, rejected: 0, waiting: 0, retried: 0, stopped: null };

async function loadSyncEngine(flags: { mode?: boolean; posCash?: boolean }) {
  vi.stubEnv("VITE_OFFLINE_MODE_ENABLED", flags.mode ? "1" : "");
  vi.stubEnv("VITE_OFFLINE_POS_CASH_ENABLED", flags.posCash ? "1" : "");
  vi.resetModules();
  const coldStart = await import("@/lib/offline/coldStartState");
  const outbox = await import("@/lib/offline/durableOutbox");
  const browser = await import("@/lib/offline/browserSync");
  const { queryClient } = await import("@/lib/queryClient");
  const engine = await import("@/lib/syncEngine");
  const deliver = vi.spyOn(outbox, "deliverOfflineOperations").mockResolvedValue({ ...delivered });
  const syncBrowser = vi.spyOn(browser, "syncBrowserOperations").mockResolvedValue({ ...browserSummary });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);
  const blocked = vi.spyOn(coldStart, "offlineWritesBlocked").mockReturnValue(false);
  return { engine, deliver, syncBrowser, invalidate, blocked };
}

function recordSyncEvents() {
  const events: SyncDetail[] = [];
  const handler = (event: Event) => {
    if (event instanceof CustomEvent) events.push(event.detail);
  };
  window.addEventListener("erp:sync", handler);
  return { events, stop: () => window.removeEventListener("erp:sync", handler) };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("offline mode sync run", () => {
  it("delivers the outbox, then this browser's operations, and refreshes reads after a receipt", async () => {
    const { engine, deliver, syncBrowser, invalidate } = await loadSyncEngine({ mode: true });
    syncBrowser.mockResolvedValue({ ...browserSummary, synced: 2 });
    const recorder = recordSyncEvents();
    try {
      await engine.runSync();
    } finally {
      recorder.stop();
    }
    expect(deliver).toHaveBeenCalledTimes(1);
    expect(syncBrowser).toHaveBeenCalledWith(fetch, false);
    await vi.waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ refetchType: "active" }, { cancelRefetch: false })
    );
    // A device acknowledgement never stamps "last synced".
    expect(recorder.events).toEqual([{ syncing: true }, { syncing: false, conflictDetected: false }]);
    expect(engine.isSyncInProgress()).toBe(false);
  });

  it("reports a conflict from either queue and does not refresh reads without a receipt", async () => {
    const { engine, deliver, syncBrowser, invalidate } = await loadSyncEngine({ mode: true });
    deliver.mockResolvedValue({ ...delivered, conflicts: 1 });
    const recorder = recordSyncEvents();
    await engine.runSync();
    deliver.mockResolvedValue({ ...delivered });
    syncBrowser.mockResolvedValue({ ...browserSummary, conflicts: 1 });
    await engine.runSync();
    recorder.stop();
    expect(recorder.events.filter((event) => event.syncing === false)).toEqual([
      { syncing: false, conflictDetected: true },
      { syncing: false, conflictDetected: true },
    ]);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("keeps the run alive when the read refresh fails after a receipt", async () => {
    const { engine, syncBrowser, invalidate } = await loadSyncEngine({ mode: true });
    syncBrowser.mockResolvedValue({ ...browserSummary, synced: 1 });
    invalidate.mockRejectedValue(new Error("refetch failed"));
    await expect(engine.runSync()).resolves.toBeUndefined();
    await vi.waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(engine.isSyncInProgress()).toBe(false);
  });

  it("reports a failed delivery and lets the next run start", async () => {
    const { engine, deliver, syncBrowser } = await loadSyncEngine({ mode: true });
    deliver.mockRejectedValueOnce(new Error("OFFLINE_SERVER_UNREACHABLE"));
    const recorder = recordSyncEvents();
    await engine.runSync();
    expect(recorder.events.at(-1)).toEqual({ syncing: false, error: "OFFLINE_SERVER_UNREACHABLE" });
    expect(syncBrowser).not.toHaveBeenCalled();
    deliver.mockRejectedValueOnce({ status: 500 });
    await engine.runSync();
    recorder.stop();
    expect(recorder.events.at(-1)).toEqual({ syncing: false, error: "OFFLINE_DELIVERY_FAILED" });
    expect(engine.isSyncInProgress()).toBe(false);
  });

  it("runs one sync at a time", async () => {
    const { engine, deliver } = await loadSyncEngine({ mode: true });
    let release: (value: typeof delivered) => void = () => undefined;
    deliver.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    const first = engine.runSync();
    await vi.waitFor(() => expect(deliver).toHaveBeenCalledTimes(1));
    expect(engine.isSyncInProgress()).toBe(true);
    await engine.runSync();
    expect(deliver).toHaveBeenCalledTimes(1);
    release({ ...delivered });
    await first;
    expect(engine.isSyncInProgress()).toBe(false);
  });

  it("never delivers from a read-only cold-start tab, even if it became one during the run", async () => {
    const { engine, deliver, syncBrowser, blocked } = await loadSyncEngine({ mode: true });
    blocked.mockReturnValue(true);
    const recorder = recordSyncEvents();
    await engine.runSync();
    expect(recorder.events).toEqual([]);
    blocked.mockReturnValueOnce(false).mockReturnValue(true);
    await engine.runSync();
    recorder.stop();
    expect(recorder.events).toEqual([{ syncing: true }, { syncing: false }]);
    expect(deliver).not.toHaveBeenCalled();
    expect(syncBrowser).not.toHaveBeenCalled();
  });

  it("delivers only the POS cash sales of this browser when only offline POS cash is built in", async () => {
    const { engine, deliver, syncBrowser } = await loadSyncEngine({ posCash: true });
    await engine.runSync();
    expect(deliver).not.toHaveBeenCalled();
    expect(syncBrowser).toHaveBeenCalledWith(fetch, true);
  });
});
