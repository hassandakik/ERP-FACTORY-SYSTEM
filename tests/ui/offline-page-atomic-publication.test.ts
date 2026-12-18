// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
// Dexie builds (lazy) query objects only when IDBKeyRange exists; node has
// none. Every method that would execute against IndexedDB is spied below.
vi.hoisted(() => vi.stubGlobal("IDBKeyRange", class {}));
import Dexie from "dexie";
import { defined } from "@shared/defined";
import { db, type OfflineReadGrant, type OfflineReadSnapshot } from "../../client/src/lib/db";
import {
  _testOnly_resetCompanyCacheScope,
  activateCompanyCacheScope,
  captureCompanyReadSnapshot,
} from "../../client/src/lib/companyCacheScope";
import { VAULT_CHECK_VALUE } from "../../client/src/lib/offline/offlineReadCacheFindColdStartTicket";
import { offlineReadinessKey } from "../../client/src/lib/offline/offlineReadPolicy";
import {
  savePageResponse,
  savePageResponsesAtomically,
  type AtomicPageResponse,
} from "../../client/src/lib/offline/offlinePageSnapshots";
import {
  activateVerifiedOfflineReadScope,
  revokeOfflineReadScope,
  unlockVerifiedOfflineReadVault,
  unlockedVault,
  verificationVersion,
} from "../../client/src/lib/offline/saveVerifiedOfflineReadBatch";
import * as snapshotVault from "../../client/src/lib/offline/secureSnapshotVault";
import { installMemoryDexie } from "./dexieMemoryTables";

// Real verified scope, real passphrase vault (WebCrypto), real company read
// fence, real sanitizer; only IndexedDB is replaced, by memory-backed spies on
// the real Dexie tables whose transaction restores every table on a throw.
const actor = { companyId: 7, userId: "actor-a" };
const PASSPHRASE = "correct horse battery staple";
const rows = new Map<string, OfflineReadSnapshot>();
const grants = new Map<string, OfflineReadGrant>();
const realSeal = snapshotVault.sealOfflineVaultBody;
let grant: OfflineReadGrant;
let storage: ReturnType<typeof installMemoryDexie>;
let snapshots: ReturnType<typeof storage.memoryTable<OfflineReadSnapshot, string>>;
let sealCount = 0;
let afterSeal: (() => void) | null = null;

beforeAll(async () => {
  const vault = await snapshotVault.deriveOfflineVaultKey(PASSPHRASE);
  const preparedAt = 1;
  const expiresAt = 9_999_999_999_999;
  grant = {
    key: offlineReadinessKey(actor.companyId, actor.userId),
    ...actor,
    status: "ready",
    preparedAt,
    expiresAt,
    completed: 0,
    total: 0,
    errors: "",
    protection: snapshotVault.OFFLINE_VAULT_SCHEME,
    vaultSalt: vault.salt,
    vaultCheck: await realSeal(VAULT_CHECK_VALUE, vault, snapshotVault.vaultCheckScope(actor, preparedAt, expiresAt)),
  };
});

function entry(page: number, revision: string | null, controller?: AbortController): AtomicPageResponse {
  const representation = JSON.stringify(["/daybook", `/api/daybook?page=${page}`, []]);
  return {
    context: {
      actor,
      company: captureCompanyReadSnapshot(),
      version: verificationVersion,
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

/** The stored page bodies, opened with the unlocked vault, in page order. */
async function bodies(): Promise<{ page: number; revision: string | null }[]> {
  const vault = defined(unlockedVault, "unlocked vault").vault;
  const opened = await Promise.all(
    [...rows.values()].map(async (row) => {
      const envelope: { body: string } = JSON.parse(await snapshotVault.openOfflineVaultBody(row.body, vault, row));
      const body: { page: number; revision: string | null } = JSON.parse(envelope.body);
      return body;
    })
  );
  return opened.sort((a, b) => a.page - b.page);
}

describe("atomic coherent page publication", () => {
  beforeEach(async () => {
    rows.clear();
    grants.clear();
    grants.set(grant.key, grant);
    sealCount = 0;
    afterSeal = null;
    storage = installMemoryDexie();
    snapshots = storage.memoryTable(db.offlineReadSnapshots, rows, (row) => row.key);
    storage.memoryTable(db.offlineReadGrants, grants, (row) => row.key);
    storage.memoryIndex(db.offlineReadSnapshots, (value) =>
      [...rows.values()].filter((row) => JSON.stringify([row.companyId, row.userId]) === JSON.stringify(value))
    );
    vi.spyOn(snapshotVault, "sealOfflineVaultBody").mockImplementation(async (body, vault, scope) => {
      const sealed = await realSeal(body, vault, scope);
      sealCount++;
      afterSeal?.();
      return sealed;
    });
    _testOnly_resetCompanyCacheScope();
    activateCompanyCacheScope(actor.companyId);
    activateVerifiedOfflineReadScope(actor);
    expect(await unlockVerifiedOfflineReadVault(PASSPHRASE)).toBe(true);
  });

  afterEach(() => {
    revokeOfflineReadScope();
    _testOnly_resetCompanyCacheScope();
    vi.restoreAllMocks();
  });

  it("keeps complete A on cancellation during B staging and switches all pages together on success", async () => {
    expect(await savePageResponsesAtomically([entry(1, "A"), entry(2, "A")])).toBe(true);
    const controller = new AbortController();
    afterSeal = () => {
      if (sealCount === 3) controller.abort();
    };
    expect(await savePageResponsesAtomically([entry(1, "B", controller), entry(2, "B", controller)])).toBe(false);
    expect((await bodies()).map((body) => body.revision)).toEqual(["A", "A"]);
    afterSeal = null;
    expect(await savePageResponsesAtomically([entry(1, "B"), entry(2, "B")])).toBe(true);
    expect((await bodies()).map((body) => body.revision)).toEqual(["B", "B"]);
  });

  it("rolls back the whole candidate on quota/write failure", async () => {
    expect(await savePageResponsesAtomically([entry(1, "A"), entry(2, "A")])).toBe(true);
    // The quota runs out after the first page of B has been written.
    snapshots.bulkPut.mockImplementationOnce((items: readonly OfflineReadSnapshot[]) => {
      const [first] = items;
      rows.set(first.key, { ...first });
      return Dexie.Promise.reject(new Error("QuotaExceededError"));
    });
    expect(await savePageResponsesAtomically([entry(1, "B"), entry(2, "B")])).toBe(false);
    expect(snapshots.bulkPut).toHaveBeenCalledTimes(2);
    expect((await bodies()).map((body) => body.revision)).toEqual(["A", "A"]);
  });

  it("does not let an ordinary single-page read split a prepared revision", async () => {
    expect(await savePageResponsesAtomically([entry(1, "A"), entry(2, "A")])).toBe(true);

    const livePage = entry(1, null);
    expect(await savePageResponse(livePage.context, livePage.response)).toBe(false);
    expect((await bodies()).map((body) => body.revision)).toEqual(["A", "A"]);

    expect(await savePageResponsesAtomically([entry(1, "B"), entry(2, "B")])).toBe(true);
    expect((await bodies()).map((body) => body.revision)).toEqual(["B", "B"]);
  });
});
