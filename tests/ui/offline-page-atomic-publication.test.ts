// @vitest-environment node
import type { OfflineReadSnapshot } from "@/lib/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  rows: new Map<string, OfflineReadSnapshot>(),
  failBulkPut: false,
  sealCount: 0,
  abortAfterSeal: null as null | (() => void),
}));

const actor = { companyId: 7, userId: "actor-a" };
const vault = { companyId: 7, userId: "actor-a", vault: { salt: "salt" } };
const grant = {
  ...actor,
  status: "ready",
  protection: "erp-offline-aes-gcm-v1",
  vaultSalt: "salt",
  preparedAt: 1,
  expiresAt: 9_999_999_999_999,
};

function entry(page: number, revision: string | null, controller?: AbortController) {
  const representation = JSON.stringify(["/daybook", `/api/daybook?page=${page}`, []]);
  return {
    context: {
      actor,
      company: { companyId: 7, revision: 1, transitioning: false },
      version: 1,
      url: `/api/daybook?page=${page}`,
      representation,
      requestedAt: Date.now(),
      signal: controller?.signal,
    },
    response: new Response(JSON.stringify({ page, revision, items: [{ id: `${revision ?? "live"}-${page}` }] }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "X-ERP-Offline-Read-Scope": "7:actor-a",
        ...(revision ? { "X-ERP-Offline-Dataset-Revision": revision } : {}),
      },
    }),
  };
}

function bodies() {
  return [...harness.rows.values()].map((row) => JSON.parse(JSON.parse(row.body).body)).sort((a, b) => a.page - b.page);
}

describe("atomic coherent page publication", () => {
  beforeEach(async () => {
    harness.rows.clear();
    harness.failBulkPut = false;
    harness.sealCount = 0;
    harness.abortAfterSeal = null;
    vi.resetModules();
    const table = {
      get: async (key: string) => harness.rows.get(key),
      where: () => ({
        equals: () => ({
          filter: (predicate: (row: OfflineReadSnapshot) => boolean) => ({
            toArray: async () => [...harness.rows.values()].filter(predicate),
          }),
        }),
      }),
      bulkDelete: async (keys: string[]) => keys.forEach((key) => harness.rows.delete(key)),
      bulkPut: async (rows: OfflineReadSnapshot[]) => {
        if (harness.failBulkPut) throw new Error("QuotaExceededError");
        rows.forEach((row) => harness.rows.set(row.key, { ...row }));
      },
    };
    const db = await import("../../client/src/lib/db");
    vi.spyOn(db, "db", "get").mockImplementation(
      vi.fn().mockReturnValue({
        offlineReadSnapshots: table,
        offlineReadGrants: {},
        transaction: async (_mode: string, _snapshots: unknown, _grants: unknown, callback: () => Promise<void>) => {
          const before = new Map([...harness.rows].map(([key, row]) => [key, { ...row }]));
          try {
            await callback();
          } catch (error) {
            harness.rows.clear();
            before.forEach((row, key) => harness.rows.set(key, row));
            throw error;
          }
        },
      })
    );
    const offlineReadCacheFindColdStartTicket =
      await import("../../client/src/lib/offline/offlineReadCacheFindColdStartTicket");
    vi.spyOn(offlineReadCacheFindColdStartTicket, "getOfflineReadGrant").mockImplementation(
      vi.fn().mockImplementation(async () => grant)
    );
    const saveVerifiedOfflineReadBatch = await import("../../client/src/lib/offline/saveVerifiedOfflineReadBatch");
    vi.spyOn(saveVerifiedOfflineReadBatch, "getVerifiedOfflineReadScope").mockImplementation(
      vi.fn().mockImplementation(() => actor)
    );
    vi.spyOn(saveVerifiedOfflineReadBatch, "isColdStartReadOnly").mockImplementation(
      vi.fn().mockImplementation(() => false)
    );
    vi.spyOn(saveVerifiedOfflineReadBatch, "unlockedVault", "get").mockImplementation(vi.fn().mockReturnValue(vault));
    vi.spyOn(saveVerifiedOfflineReadBatch, "verificationVersion", "get").mockImplementation(vi.fn().mockReturnValue(1));
    const companyCacheScope = await import("../../client/src/lib/companyCacheScope");
    vi.spyOn(companyCacheScope, "assertCompanyReadSnapshot").mockImplementation(vi.fn());
    const secureSnapshotVault = await import("../../client/src/lib/offline/secureSnapshotVault");
    vi.spyOn(secureSnapshotVault, "sealOfflineVaultBody").mockImplementation(
      vi.fn().mockImplementation(async (body: string) => {
        harness.sealCount++;
        harness.abortAfterSeal?.();
        return body;
      })
    );
    vi.spyOn(secureSnapshotVault, "openOfflineVaultBody").mockImplementation(
      vi.fn().mockImplementation(async (body: string) => body)
    );
    const sanitizeOfflineSnapshot = await import("../../client/src/lib/offline/sanitizeOfflineSnapshot");
    vi.spyOn(sanitizeOfflineSnapshot, "sanitizeOfflineSnapshotBody").mockImplementation(
      vi.fn().mockImplementation((_url: string, body: string) => body)
    );
  });

  it("keeps complete A on cancellation during B staging and switches all pages together on success", async () => {
    const api = await import("../../client/src/lib/offline/offlinePageSnapshots");
    expect(await api.savePageResponsesAtomically([entry(1, "A"), entry(2, "A")])).toBe(true);
    const controller = new AbortController();
    harness.abortAfterSeal = () => {
      if (harness.sealCount === 3) controller.abort();
    };
    expect(await api.savePageResponsesAtomically([entry(1, "B", controller), entry(2, "B", controller)])).toBe(false);
    expect(bodies().map((body) => body.revision)).toEqual(["A", "A"]);
    harness.abortAfterSeal = null;
    expect(await api.savePageResponsesAtomically([entry(1, "B"), entry(2, "B")])).toBe(true);
    expect(bodies().map((body) => body.revision)).toEqual(["B", "B"]);
  });

  it("rolls back the whole candidate on quota/write failure", async () => {
    const api = await import("../../client/src/lib/offline/offlinePageSnapshots");
    expect(await api.savePageResponsesAtomically([entry(1, "A"), entry(2, "A")])).toBe(true);
    harness.failBulkPut = true;
    expect(await api.savePageResponsesAtomically([entry(1, "B"), entry(2, "B")])).toBe(false);
    harness.failBulkPut = false;
    expect(bodies().map((body) => body.revision)).toEqual(["A", "A"]);
  });

  it("does not let an ordinary single-page read split a prepared revision", async () => {
    const api = await import("../../client/src/lib/offline/offlinePageSnapshots");
    expect(await api.savePageResponsesAtomically([entry(1, "A"), entry(2, "A")])).toBe(true);

    const livePage = entry(1, null);
    expect(await api.savePageResponse(livePage.context, livePage.response)).toBe(false);
    expect(bodies().map((body) => body.revision)).toEqual(["A", "A"]);

    expect(await api.savePageResponsesAtomically([entry(1, "B"), entry(2, "B")])).toBe(true);
    expect(bodies().map((body) => body.revision)).toEqual(["B", "B"]);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
