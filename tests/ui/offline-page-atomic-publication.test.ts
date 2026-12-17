// @vitest-environment node
import type { OfflineReadSnapshot } from "@/lib/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  rows: new Map<string, OfflineReadSnapshot>(),
  failBulkPut: false,
  sealCount: 0,
  abortAfterSeal: null as null | (() => void),
}));

vi.mock("../../client/src/lib/db", () => {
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
  return {
    db: {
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
    },
  };
});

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

vi.mock("../../client/src/lib/offline/offlineReadCacheFindColdStartTicket", () => ({
  getOfflineReadGrant: async () => grant,
  getVerifiedOfflineReadScope: () => actor,
}));
vi.mock("../../client/src/lib/offline/saveVerifiedOfflineReadBatch", () => ({
  getVerifiedOfflineReadScope: () => actor,
  isColdStartReadOnly: () => false,
  unlockedVault: vault,
  verificationVersion: 1,
  wipeColdStartAccess: vi.fn(),
}));
vi.mock("../../client/src/lib/companyCacheScope", () => ({ assertCompanyReadSnapshot: vi.fn() }));
vi.mock("../../client/src/lib/offline/secureSnapshotVault", () => ({
  OFFLINE_VAULT_SCHEME: "erp-offline-aes-gcm-v1",
  sealOfflineVaultBody: async (body: string) => {
    harness.sealCount++;
    harness.abortAfterSeal?.();
    return body;
  },
  openOfflineVaultBody: async (body: string) => body,
}));
vi.mock("../../client/src/lib/offline/sanitizeOfflineSnapshot", () => ({
  sanitizeOfflineSnapshotBody: (_url: string, body: string) => body,
}));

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
  beforeEach(() => {
    harness.rows.clear();
    harness.failBulkPut = false;
    harness.sealCount = 0;
    harness.abortAfterSeal = null;
    vi.resetModules();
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
