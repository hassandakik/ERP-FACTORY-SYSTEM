import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  _testOnly_resetCompanyCacheScope,
  activateCompanyCacheScope,
  captureCompanyReadSnapshot,
} from "@/lib/companyCacheScope";
import {
  activateVerifiedOfflineReadScope,
  saveVerifiedOfflineReadBatch,
} from "@/lib/offline/saveVerifiedOfflineReadBatch";
import {
  pageReadContext,
  readPageResponse,
  savePageResponse,
  savePageResponsesAtomically,
  type AtomicPageResponse,
} from "@/lib/offline/offlinePageSnapshots";
import { defined } from "@shared/defined";
import { installMemoryOfflineDb, type MemoryOfflineDb } from "./offline/memoryOfflineDb";

// The real vault, sealing, sanitizer, company fence and verified scope run on
// in-memory IndexedDB tables. Only the storage engine is replaced.
const actor = { companyId: 7, userId: "actor-a" };
const passphrase = "atomic-publication-passphrase";

const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
let store: MemoryOfflineDb;
/** Called after each AES-GCM seal of a staged page. */
let afterSeal: (() => void) | null = null;

function entry(page: number, revision: string | null, controller?: AbortController): AtomicPageResponse {
  const context = pageReadContext(
    `/api/daybook?page=${page}`,
    { signal: controller?.signal },
    captureCompanyReadSnapshot(),
    "/daybook"
  );
  return {
    context: defined(context, "a verified page read context"),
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

/** The decrypted page bodies that are currently published, by page number. */
async function bodies(): Promise<Array<{ page: number; revision: string | null }>> {
  const published: Array<{ page: number; revision: string | null }> = [];
  for (const page of [1, 2]) {
    const context = defined(
      pageReadContext(`/api/daybook?page=${page}`, undefined, captureCompanyReadSnapshot(), "/daybook"),
      "a read context"
    );
    const response = await readPageResponse(context);
    if (response) published.push(await response.json());
  }
  return published;
}

describe("atomic coherent page publication", () => {
  afterEach(() => vi.restoreAllMocks());

  beforeEach(async () => {
    store = installMemoryOfflineDb();
    afterSeal = null;
    _testOnly_resetCompanyCacheScope();
    activateCompanyCacheScope(actor.companyId);
    activateVerifiedOfflineReadScope(actor);
    await saveVerifiedOfflineReadBatch(
      { ...actor, snapshots: [{ url: "/api/inventory", body: JSON.stringify({ data: [] }) }], total: 1 },
      passphrase
    );
    vi.spyOn(crypto.subtle, "encrypt").mockImplementation(async (algorithm, key, data) => {
      const sealed = await encrypt(algorithm, key, data);
      afterSeal?.();
      return sealed;
    });
  });

  it("keeps complete A on cancellation during B staging and switches all pages together on success", async () => {
    expect(await savePageResponsesAtomically([entry(1, "A"), entry(2, "A")])).toBe(true);
    const controller = new AbortController();
    // Cancel after the first B page is sealed and before the second is staged.
    let sealedB = 0;
    afterSeal = () => {
      sealedB++;
      if (sealedB === 1) controller.abort();
    };
    expect(await savePageResponsesAtomically([entry(1, "B", controller), entry(2, "B", controller)])).toBe(false);
    expect(sealedB).toBeGreaterThanOrEqual(1);
    afterSeal = null;
    expect((await bodies()).map((body) => body.revision)).toEqual(["A", "A"]);
    expect(await savePageResponsesAtomically([entry(1, "B"), entry(2, "B")])).toBe(true);
    expect((await bodies()).map((body) => body.revision)).toEqual(["B", "B"]);
  });

  it("rolls back the whole candidate on quota/write failure", async () => {
    expect(await savePageResponsesAtomically([entry(1, "A"), entry(2, "A")])).toBe(true);
    store.offlineReadSnapshots.failWrites = new DOMException("The quota has been exceeded.", "QuotaExceededError");
    expect(await savePageResponsesAtomically([entry(1, "B"), entry(2, "B")])).toBe(false);
    store.offlineReadSnapshots.failWrites = null;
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
