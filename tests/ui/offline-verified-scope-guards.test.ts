/**
 * The guards around the live, verified offline scope: who may unlock the vault,
 * what a failed live verification leaves behind, and when a save or a
 * cold-start ticket is refused. Real modules on in-memory IndexedDB.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activateVerifiedOfflineReadScope,
  getVerifiedOfflineReadScope,
  issueColdStartTicket,
  lockVerifiedOfflineReadVault,
  revokeOfflineReadScope,
  saveVerifiedOfflineReadBatch,
  unlockColdStartReadOnly,
  unlockVerifiedOfflineReadVault,
  unlockedVault,
  verifiedTransactionIdentity,
  verifyOfflineReadScope,
} from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { installMemoryOfflineDb } from "./offline/memoryOfflineDb";
import { verifiedBrowserActor } from "./offline/verifiedBrowserActor";

const actor = { companyId: 21, userId: "guard-user" };
/** The passphrase ./offline/verifiedBrowserActor prepares the vault with. */
const passphrase = "verified-browser-actor-passphrase";
const batch = { ...actor, snapshots: [{ url: "/api/inventory", body: JSON.stringify({ data: [1] }) }], total: 1 };

function serveIdentity(identity: Record<string, unknown>, init: ResponseInit = { status: 200 }) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input) => new Response(JSON.stringify(identity[String(input)]), init))
  );
}

function identity(me: unknown, companies: unknown, session: unknown = { companyId: actor.companyId }) {
  return { "/api/auth/me": me, "/api/auth/session-company": session, "/api/user/companies": companies };
}

const activeMe = { id: actor.userId, active: true };
const assigned = [{ companyId: actor.companyId, companyActive: true }];

afterEach(() => {
  revokeOfflineReadScope();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("transaction identity", () => {
  it("is the live identity of the verified actor and nobody else", async () => {
    await verifiedBrowserActor(actor, "Cashier");
    expect(verifiedTransactionIdentity(actor)?.["/api/auth/me"]).toMatchObject({ id: actor.userId });
    expect(verifiedTransactionIdentity({ ...actor, companyId: 22 })).toBeNull();
    revokeOfflineReadScope();
    expect(verifiedTransactionIdentity(actor)).toBeNull();
  });
});

describe("verified scope activation and verification", () => {
  it("refuses an actor without a company or a user", () => {
    expect(() => activateVerifiedOfflineReadScope({ companyId: 0, userId: "u" })).toThrow();
    expect(() => activateVerifiedOfflineReadScope({ companyId: 3, userId: "  " })).toThrow();
    expect(getVerifiedOfflineReadScope()).toBeNull();
  });

  it("expires the scope after its time to live", () => {
    activateVerifiedOfflineReadScope(actor, 0);
    expect(getVerifiedOfflineReadScope()).toBeNull();
  });

  it("does not verify an invalid company, a failed request or a thrown network error", async () => {
    installMemoryOfflineDb();
    serveIdentity(identity(activeMe, assigned));
    expect(await verifyOfflineReadScope(-1)).toBeNull();
    serveIdentity(identity(activeMe, assigned), { status: 500 });
    expect(await verifyOfflineReadScope(actor.companyId)).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => {
        throw new TypeError("offline");
      })
    );
    expect(await verifyOfflineReadScope(actor.companyId)).toBeNull();
    expect(getVerifiedOfflineReadScope()).toBeNull();
  });

  it("does not verify a user whose session has another company selected", async () => {
    installMemoryOfflineDb();
    serveIdentity(identity(activeMe, assigned, { companyId: 99 }));
    expect(await verifyOfflineReadScope(actor.companyId)).toBeNull();
  });

  it("wipes every cold-start key of a user the server reports as disabled", async () => {
    const store = await verifiedBrowserActor(actor, "Cashier");
    expect(store.offlineColdStartTickets.rows.size).toBe(1);
    serveIdentity(identity({ id: actor.userId, active: false }, assigned));
    expect(await verifyOfflineReadScope(actor.companyId)).toBeNull();
    expect(store.offlineColdStartTickets.rows.size).toBe(0);
    // Every company's ticket goes; the grants stay sealed and unusable without a ticket.
    expect(store.offlineReadGrants.rows.size).toBe(1);
  });

  it("wipes only the company's key and cached data when the user was removed from it", async () => {
    const store = await verifiedBrowserActor(actor, "Cashier");
    serveIdentity(identity(activeMe, [{ companyId: actor.companyId, companyActive: false }]));
    expect(await verifyOfflineReadScope(actor.companyId)).toBeNull();
    expect(store.offlineColdStartTickets.rows.size).toBe(0);
    expect(store.offlineReadGrants.rows.size).toBe(0);
    expect(store.offlineReadSnapshots.rows.size).toBe(0);
  });
});

describe("vault unlock", () => {
  it("needs a live verified scope", async () => {
    installMemoryOfflineDb();
    expect(await unlockVerifiedOfflineReadVault(passphrase)).toBe(false);
  });

  it("opens with the preparation passphrase only", async () => {
    await verifiedBrowserActor(actor, "Cashier");
    expect(await unlockVerifiedOfflineReadVault("a-wrong-passphrase")).toBe(false);
    expect(unlockedVault).toBeNull();
    expect(await unlockVerifiedOfflineReadVault(passphrase)).toBe(true);
    expect(unlockedVault).toMatchObject(actor);
  });

  it("is dropped when the user is re-verified while the key is derived", async () => {
    await verifiedBrowserActor(actor, "Cashier");
    const deriveBits = crypto.subtle.deriveBits.bind(crypto.subtle);
    const deriveKey = crypto.subtle.deriveKey.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "deriveBits").mockImplementation(async (...args) => {
      activateVerifiedOfflineReadScope(actor);
      return deriveBits(...args);
    });
    vi.spyOn(crypto.subtle, "deriveKey").mockImplementation(async (...args) => {
      activateVerifiedOfflineReadScope(actor);
      return deriveKey(...args);
    });
    expect(await unlockVerifiedOfflineReadVault(passphrase)).toBe(false);
    expect(unlockedVault).toBeNull();
  });
});

describe("saving a batch", () => {
  it("refuses a batch for an actor that is not verified", async () => {
    installMemoryOfflineDb();
    await expect(saveVerifiedOfflineReadBatch(batch)).rejects.toThrow();
  });

  it("refuses an incomplete dataset or one with a repeated or unnormalized URL", async () => {
    const store = await verifiedBrowserActor(actor, "Cashier");
    const grantBefore = structuredClone([...store.offlineReadGrants.rows.values()]);
    const row = batch.snapshots[0];
    await expect(saveVerifiedOfflineReadBatch({ ...batch, total: 2 }, passphrase)).rejects.toThrow();
    await expect(
      saveVerifiedOfflineReadBatch({ ...batch, snapshots: [row, row], total: 2 }, passphrase)
    ).rejects.toThrow();
    await expect(
      saveVerifiedOfflineReadBatch({ ...batch, snapshots: [{ ...row, url: "/api/inventory?" }] }, passphrase)
    ).rejects.toThrow();
    expect([...store.offlineReadGrants.rows.values()]).toEqual(grantBefore);
  });

  it("refuses to publish when the scope was revoked while the rows were sealed", async () => {
    const store = await verifiedBrowserActor(actor, "Cashier");
    const grantBefore = structuredClone([...store.offlineReadGrants.rows.values()]);
    const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "encrypt").mockImplementation(async (...args) => {
      revokeOfflineReadScope();
      return encrypt(...args);
    });
    await expect(saveVerifiedOfflineReadBatch(batch, passphrase)).rejects.toThrow();
    expect([...store.offlineReadGrants.rows.values()]).toEqual(grantBefore);
  });

  it("does not reuse an expired vault generation for the same passphrase", async () => {
    const store = await verifiedBrowserActor(actor, "Cashier");
    const [previous] = [...store.offlineReadGrants.rows.values()];
    for (const [key, grant] of store.offlineReadGrants.rows)
      store.offlineReadGrants.rows.set(key, Object.assign({}, grant, { expiresAt: Date.now() - 1 }));
    const oldSalt = Reflect.get(previous, "vaultSalt");
    await saveVerifiedOfflineReadBatch(batch, passphrase);
    const [next] = [...store.offlineReadGrants.rows.values()];
    expect(Reflect.get(next, "vaultSalt")).not.toBe(oldSalt);
  });
});

describe("cold-start tickets", () => {
  it("are not sealed while the vault is locked or for a grant of another vault generation", async () => {
    const store = await verifiedBrowserActor(actor, "Cashier");
    store.offlineColdStartTickets.rows.clear();
    lockVerifiedOfflineReadVault();
    await issueColdStartTicket();
    expect(store.offlineColdStartTickets.rows.size).toBe(0);

    expect(await unlockVerifiedOfflineReadVault(passphrase)).toBe(true);
    store.offlineColdStartTickets.rows.clear();
    for (const [key, grant] of store.offlineReadGrants.rows)
      store.offlineReadGrants.rows.set(key, Object.assign({}, grant, { vaultSalt: "another-generation" }));
    await issueColdStartTicket();
    expect(store.offlineColdStartTickets.rows.size).toBe(0);
  });

  it("never fail the caller when the ticket cannot be stored", async () => {
    const store = await verifiedBrowserActor(actor, "Cashier");
    store.offlineColdStartTickets.rows.clear();
    store.offlineColdStartTickets.failWrites = new DOMException("full", "QuotaExceededError");
    await expect(issueColdStartTicket()).resolves.toBeUndefined();
    expect(store.offlineColdStartTickets.rows.size).toBe(0);
  });

  it("cannot open a read-only cold start when no ticket is available", async () => {
    installMemoryOfflineDb();
    expect(await unlockColdStartReadOnly(passphrase)).toBe(false);
    expect(getVerifiedOfflineReadScope()).toBeNull();
  });
});
