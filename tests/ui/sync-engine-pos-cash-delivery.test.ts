/**
 * With only the POS cash rollout switched on, `runSync` delivers the sales a
 * laptop saved offline straight to the cloud (the legacy replay queues stay
 * off). It reports the run on `erp:sync`, refreshes the screens only after a
 * verified cloud receipt, and never sends anything from a read-only cold
 * start. Real offline modules on in-memory IndexedDB; only the network is fake.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The rollout flag is read when the feature-flag module loads, so it is set
// before any import below (vi.hoisted runs first).
vi.hoisted(() => {
  vi.stubEnv("VITE_OFFLINE_POS_CASH_ENABLED", "1");
});

import { _testOnly_resetCompanyCacheScope, activateCompanyCacheScope } from "@/lib/companyCacheScope";
import { db } from "@/lib/db";
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "@/lib/featureFlags";
import { setColdStartReadOnlyUntil } from "@/lib/offline/coldStartState";
import { saveBrowserOperation } from "@/lib/offline/browserOutbox";
import { getBrowserOperation } from "@/lib/offline/browserOperationStore";
import { activateVerifiedOfflineReadScope, revokeOfflineReadScope } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { queryClient } from "@/lib/queryClient";
import { isSyncInProgress, runSync } from "@/lib/syncEngine";
import type { BrowserOperationRecord } from "@/lib/db";
import { installMemoryOfflineDb } from "./offline/memoryOfflineDb";

const actor = { companyId: 7, userId: "cashier-1" };
/** A cash sale in USD, the only write the POS cash rollout may save offline. */
function cashSale() {
  return {
    clientSaleId: crypto.randomUUID(),
    locationId: 3,
    paymentAccountType: "cash",
    paymentAccountId: 4,
    currency: "USD",
    voucherDate: "2026-06-15",
    items: [{ stockItemId: 5, quantity: "1", rate: "25" }],
  };
}

type SyncDetail = { syncing?: boolean; error?: string; conflictDetected?: boolean; lastSyncedAt?: number };

function receiptFor(record: BrowserOperationRecord) {
  return {
    operationId: record.id,
    kind: record.kind,
    userId: record.userId,
    companyId: record.companyId,
    deviceId: record.deviceId,
    localRef: record.localRef,
    outcome: "cloud-applied",
    cloudRef: 91,
    businessDate: "2026-06-15",
  };
}

/** A cloud with this cashier signed in that accepts every operation with its receipt. */
function serveCloud(receipts: Map<string, unknown>) {
  const sent: string[] = [];
  const fetchStub = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url === "/api/auth/me") return Response.json({ id: actor.userId });
    if (url === "/api/auth/session-company") return Response.json({ companyId: actor.companyId });
    if (url === "/api/csrf-token") return Response.json({ csrfToken: "t" });
    const body = JSON.parse(String(init?.body)) as { operationId: string };
    sent.push(body.operationId);
    return Response.json(receipts.get(body.operationId) ?? {});
  });
  vi.stubGlobal("fetch", fetchStub);
  return sent;
}

let events: SyncDetail[] = [];
const record = (event: Event) => events.push((event as CustomEvent<SyncDetail>).detail);

beforeEach(() => {
  installMemoryOfflineDb();
  _testOnly_resetCompanyCacheScope();
  activateCompanyCacheScope(actor.companyId);
  activateVerifiedOfflineReadScope(actor);
  events = [];
  window.addEventListener("erp:sync", record);
});

afterEach(() => {
  window.removeEventListener("erp:sync", record);
  setColdStartReadOnlyUntil(null);
  revokeOfflineReadScope();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("runSync with the POS cash rollout", () => {
  it("runs with only the POS cash flag on", () => {
    expect(OFFLINE_POS_CASH_ENABLED).toBe(true);
    expect(OFFLINE_MODE_ENABLED).toBe(false);
  });

  it("delivers a saved sale, reports the run and refreshes the open screens after the receipt", async () => {
    const { record: saved } = await saveBrowserOperation(actor, "pos.sale.v1", cashSale());
    const sent = serveCloud(new Map([[saved.id, receiptFor(saved)]]));
    const refresh = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);

    await runSync();

    expect(sent).toEqual([saved.id]);
    expect(await getBrowserOperation(actor, saved.id)).toMatchObject({ state: "synced", cloudRef: 91 });
    expect(events).toEqual([{ syncing: true }, { syncing: false, conflictDetected: false }]);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledWith({ refetchType: "active" }, { cancelRefetch: false }));
    expect(isSyncInProgress()).toBe(false);
  });

  it("keeps the delivered result when refreshing the screens fails", async () => {
    const { record: saved } = await saveBrowserOperation(actor, "pos.sale.v1", cashSale());
    serveCloud(new Map([[saved.id, receiptFor(saved)]]));
    const refresh = vi.spyOn(queryClient, "invalidateQueries").mockRejectedValue(new Error("refetch failed"));

    await runSync();

    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(await getBrowserOperation(actor, saved.id)).toMatchObject({ state: "synced" });
    expect(events.at(-1)).toEqual({ syncing: false, conflictDetected: false });
  });

  it("does not refresh the screens when nothing was delivered", async () => {
    serveCloud(new Map());
    const refresh = vi.spyOn(queryClient, "invalidateQueries");

    await runSync();

    expect(events).toEqual([{ syncing: true }, { syncing: false, conflictDetected: false }]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("sends nothing and reports nothing from a read-only cold start", async () => {
    await saveBrowserOperation(actor, "pos.sale.v1", cashSale());
    const sent = serveCloud(new Map());
    setColdStartReadOnlyUntil(Date.now() + 60_000);

    await runSync();

    expect(sent).toEqual([]);
    expect(events).toEqual([]);
  });

  it("reports a failed run on the sync event and allows the next run", async () => {
    serveCloud(new Map());
    vi.spyOn(db.browserOperations, "where").mockImplementation(() => {
      throw new Error("IndexedDB unavailable");
    });

    await runSync();

    expect(events).toEqual([{ syncing: true }, { syncing: false, error: "IndexedDB unavailable" }]);
    expect(isSyncInProgress()).toBe(false);
  });

  it("does not start a second run while one is delivering", async () => {
    serveCloud(new Map());
    const first = runSync();
    expect(isSyncInProgress()).toBe(true);
    await runSync();
    await first;
    expect(events.filter((event) => event.syncing === true)).toHaveLength(1);
  });
});
