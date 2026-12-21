// @vitest-environment node
/**
 * Plan batch 5 (decision 10): a laptop that reaches neither the cloud nor the
 * factory server becomes a read-only viewer for at most 24 hours after the
 * user's last online sign-in. The ticket is sealed with the passphrase-derived
 * vault key, so only that passphrase opens it and its expiry cannot be edited.
 * Signing out, or a disabled account seen online, wipes it. Every write is
 * refused while it is open.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OfflineColdStartTicket, OfflineReadGrant, OfflineReadSnapshot } from "../../client/src/lib/db";

interface ScopedRow {
  key: string;
  companyId: number;
  userId: string;
}

const store = vi.hoisted(() => ({
  snapshots: new Map<string, OfflineReadSnapshot>(),
  grants: new Map<string, OfflineReadGrant>(),
  tickets: new Map<string, OfflineColdStartTicket>(),
}));

vi.mock("../../client/src/lib/db", () => {
  const table = <T extends ScopedRow>(map: Map<string, T>) => ({
    get: async (key: string) => map.get(key),
    put: async (row: T) => {
      map.set(row.key, { ...row });
    },
    bulkPut: async (rows: T[]) => {
      for (const row of rows) map.set(row.key, { ...row });
    },
    delete: async (key: string) => {
      map.delete(key);
    },
    bulkDelete: async (keys: string[]) => {
      for (const key of keys) map.delete(key);
    },
    toArray: async () => [...map.values()].map((row) => ({ ...row })),
    filter: (predicate: (row: T) => boolean) => ({
      delete: async () => {
        for (const [key, row] of map) if (predicate(row)) map.delete(key);
      },
    }),
    orderBy: (field: keyof T) => ({
      reverse: () => ({
        toArray: async () =>
          [...map.values()].map((row) => ({ ...row })).sort((a, b) => Number(b[field]) - Number(a[field])),
      }),
    }),
    where: () => ({
      equals: ([companyId, userId]: [number, string]) => ({
        delete: async () => {
          for (const [key, row] of map) if (row.companyId === companyId && row.userId === userId) map.delete(key);
        },
      }),
    }),
  });
  return {
    db: {
      transaction: async (_mode: string, _a: unknown, _b: unknown, cb: () => Promise<void>) => cb(),
      offlineReadSnapshots: table(store.snapshots),
      offlineReadGrants: table(store.grants),
      offlineColdStartTickets: table(store.tickets),
    },
  };
});

const companyId = 16;
const userId = "factory-operator";
const source = "/api/factory/raw-stock";
const passphrase = "a-strong-device-passphrase";
const body = JSON.stringify({ data: [{ batch: "CONFIDENTIAL-001", kg: 100 }] });
const me = { id: userId, username: "operator", role: "Manager", active: true };
const sessionCompany = { companyId };
const companies = [{ companyId, companyName: "Factory", companyActive: true }];

function serveIdentity(user: unknown = me, assignments: unknown = companies, selected: unknown = sessionCompany) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const payload = url === "/api/auth/me" ? user : url === "/api/auth/session-company" ? selected : assignments;
      return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
    })
  );
}

async function api() {
  return import("../../client/src/lib/offline/offlineReadCache");
}

/** Online: verify, prepare an encrypted cache, which seals the cold-start ticket. */
async function prepareOnline() {
  serveIdentity();
  const cache = await api();
  expect(await cache.verifyOfflineReadScope(companyId)).toEqual({ companyId, userId });
  await cache.saveVerifiedOfflineReadBatch(
    { companyId, userId, snapshots: [{ url: source, body }], total: 1 },
    passphrase
  );
  return cache;
}

/** A browser restart: in-memory state is gone, IndexedDB stays. */
async function restart() {
  vi.resetModules();
  vi.unstubAllGlobals();
  return api();
}

beforeEach(() => {
  store.snapshots.clear();
  store.grants.clear();
  store.tickets.clear();
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Read-only cold start (decision 10)", () => {
  it("seals a ticket online and, after a restart with no connection, opens the cache read-only with the passphrase", async () => {
    await prepareOnline();
    const [ticket] = [...store.tickets.values()];
    expect(ticket).toMatchObject({ companyId, userId });
    expect(ticket.expiresAt - ticket.verifiedAt).toBe(24 * 60 * 60 * 1000);
    expect(ticket.sealed).not.toContain("operator");

    const cache = await restart();
    const state = await import("../../client/src/lib/offline/coldStartState");
    expect(await cache.readPreparedOfflineResponse("GET", source)).toBeNull();
    expect(await cache.unlockColdStartReadOnly("wrong-passphrase-12345")).toBe(false);
    expect(cache.isColdStartReadOnly()).toBe(false);

    expect(await cache.unlockColdStartReadOnly(passphrase)).toBe(true);
    expect(cache.isColdStartReadOnly()).toBe(true);
    expect(state.coldStartReadOnlyActive()).toBe(true);
    expect(await (await cache.readPreparedOfflineResponse("GET", source))?.json()).toEqual(JSON.parse(body));
    expect(await cache.readColdStartIdentityResponse("GET", "/api/auth/me")?.json()).toEqual(me);
    expect(await cache.readColdStartIdentityResponse("GET", "/api/user/companies")?.json()).toEqual(companies);
    // Only the three identity reads, and never for a write.
    expect(cache.readColdStartIdentityResponse("GET", "/api/auth/permissions")).toBeNull();
    expect(cache.readColdStartIdentityResponse("POST", "/api/auth/me")).toBeNull();

    // Every write is refused locally while it is open.
    const refusal = state.coldStartReadOnlyResponse();
    expect(refusal.status).toBe(423);
    expect(await refusal.json()).toMatchObject({ code: "OFFLINE_COLD_START_READ_ONLY" });

    // Preparing new data is an online action only.
    await expect(
      cache.saveVerifiedOfflineReadBatch(
        { companyId, userId, snapshots: [{ url: source, body }], total: 1 },
        passphrase
      )
    ).rejects.toThrow();
  });

  it("refuses a ticket older than 24 hours, and one whose expiry was edited on disk", async () => {
    const realNow = Date.now();
    await prepareOnline();
    const cache = await restart();
    vi.spyOn(Date, "now").mockReturnValue(realNow + 25 * 60 * 60 * 1000);
    expect(await cache.findColdStartTicket()).toBeNull();
    expect(await cache.unlockColdStartReadOnly(passphrase)).toBe(false);
    vi.restoreAllMocks();

    const [ticket] = [...store.tickets.values()];
    store.tickets.set(ticket.key, {
      ...ticket,
      verifiedAt: ticket.verifiedAt + 1000,
      expiresAt: ticket.expiresAt + 1000,
    });
    const again = await restart();
    expect(await again.unlockColdStartReadOnly(passphrase)).toBe(false);
    expect(again.isColdStartReadOnly()).toBe(false);
  });

  it("wipes the ticket on sign-out, and when the server says the account is disabled", async () => {
    let cache = await prepareOnline();
    await cache.wipeColdStartAccess(userId);
    expect(store.tickets.size).toBe(0);
    cache = await restart();
    expect(await cache.unlockColdStartReadOnly(passphrase)).toBe(false);

    cache = await prepareOnline();
    expect(store.tickets.size).toBe(1);
    serveIdentity({ ...me, active: false });
    expect(await cache.verifyOfflineReadScope(companyId)).toBeNull();
    expect(store.tickets.size).toBe(0);
  });

  it("wipes a company's ticket and cached data when the account no longer belongs to it", async () => {
    const cache = await prepareOnline();
    serveIdentity(me, []);
    expect(await cache.verifyOfflineReadScope(companyId)).toBeNull();
    expect(store.tickets.size).toBe(0);
    expect(store.grants.size).toBe(0);
    expect(store.snapshots.size).toBe(0);
  });

  it("wipes previously prepared data on a strict custom type restriction without a role change", async () => {
    const cache = await prepareOnline();
    serveIdentity(me, companies, { companyId, offlineReadRestricted: true });
    expect(await cache.verifyOfflineReadScope(companyId)).toBeNull();
    expect(store.tickets.size).toBe(0);
    expect(store.grants.size).toBe(0);
    expect(store.snapshots.size).toBe(0);
    expect(await cache.readPreparedOfflineResponse("GET", source)).toBeNull();
  });

  it("ends the read-only view when the user is verified online again", async () => {
    await prepareOnline();
    const cache = await restart();
    const state = await import("../../client/src/lib/offline/coldStartState");
    expect(await cache.unlockColdStartReadOnly(passphrase)).toBe(true);
    serveIdentity();
    expect(await cache.verifyOfflineReadScope(companyId)).toEqual({ companyId, userId });
    expect(cache.isColdStartReadOnly()).toBe(false);
    expect(state.coldStartReadOnlyActive()).toBe(false);
  });
});

describe("verified offline read scope refresh", () => {
  const actor = { companyId, userId };
  const liveTransport = async (url: RequestInfo | URL) => {
    const payload =
      String(url) === "/api/auth/me" ? me : String(url) === "/api/auth/session-company" ? sessionCompany : companies;
    return new Response(JSON.stringify(payload));
  };

  it("keeps live write identity only for the current verified actor", async () => {
    await prepareOnline();
    const scope = await import("@/lib/offline/saveVerifiedOfflineReadBatch");
    expect(scope.verifiedTransactionIdentity(actor)).not.toBeNull();
    expect(scope.verifiedTransactionIdentity({ ...actor, userId: "other" })).toBeNull();
    const signal = new AbortController().signal;
    expect(await scope.reverifyUnlockedOfflineScope(actor, liveTransport, signal)).toBe(true);
    expect(scope.verifiedTransactionIdentity(actor)).not.toBeNull();
    scope.revokeOfflineReadScope();
    expect(scope.verifiedTransactionIdentity(actor)).toBeNull();
    expect(await scope.reverifyUnlockedOfflineScope(actor, liveTransport, signal)).toBe(false);
  });

  it("revokes the unlocked vault during refresh when custom access becomes online-only", async () => {
    await prepareOnline();
    const scope = await import("@/lib/offline/saveVerifiedOfflineReadBatch");
    serveIdentity(me, companies, { companyId, offlineReadRestricted: true });
    expect(await scope.reverifyUnlockedOfflineScope(actor, fetch, new AbortController().signal)).toBe(false);
    expect(scope.verifiedTransactionIdentity(actor)).toBeNull();
    expect(scope.unlockedVault).toBeNull();
    expect(store.tickets.size).toBe(0);
    expect(store.grants.size).toBe(0);
    expect(store.snapshots.size).toBe(0);
  });

  it("does not clear a live unlocked vault on network or transient service failure", async () => {
    await prepareOnline();
    const scope = await import("@/lib/offline/saveVerifiedOfflineReadBatch");
    const signal = new AbortController().signal;
    const vault = scope.unlockedVault;
    const unavailable = async () => new Response("Unavailable", { status: 503 });
    expect(await scope.reverifyUnlockedOfflineScope(actor, unavailable, signal)).toBe(false);
    expect(scope.unlockedVault).toBe(vault);
    expect(
      await scope.reverifyUnlockedOfflineScope(
        actor,
        async () => {
          throw new Error("network");
        },
        signal
      )
    ).toBe(false);
    expect(scope.unlockedVault).toBe(vault);
    const cached = async () => new Response("{}", { headers: { "X-ERP-Offline-Snapshot": "1" } });
    expect(await scope.reverifyUnlockedOfflineScope(actor, cached, signal)).toBe(false);
    expect(scope.unlockedVault).toBe(vault);
  });

  it("revokes the cached scope when the server refuses access or changes the active role", async () => {
    await prepareOnline();
    const scope = await import("@/lib/offline/saveVerifiedOfflineReadBatch");
    const signal = new AbortController().signal;
    expect(
      await scope.reverifyUnlockedOfflineScope(actor, async () => new Response(null, { status: 403 }), signal)
    ).toBe(false);
    expect(scope.getVerifiedOfflineReadScope()).toBeNull();
    expect(store.grants.size).toBe(0);
    await prepareOnline();
    const changedRole = async (url: RequestInfo | URL) =>
      String(url) === "/api/auth/me" ? new Response(JSON.stringify({ ...me, role: "View Only" })) : liveTransport(url);
    expect(await scope.reverifyUnlockedOfflineScope(actor, changedRole, signal)).toBe(false);
    expect(scope.getVerifiedOfflineReadScope()).toBeNull();
    expect(scope.unlockedVault).toBeNull();
    expect(store.tickets.size).toBe(0);
  });

  it("does not restore access after a cancellation or an intervening sign-out", async () => {
    await prepareOnline();
    const scope = await import("@/lib/offline/saveVerifiedOfflineReadBatch");
    const controller = new AbortController();
    controller.abort();
    const transport = vi.fn(liveTransport);
    expect(await scope.reverifyUnlockedOfflineScope(actor, transport, controller.signal)).toBe(false);
    expect(transport).not.toHaveBeenCalled();
    const revokeWhileReading = async (url: RequestInfo | URL) => {
      scope.revokeOfflineReadScope();
      return liveTransport(url);
    };
    expect(await scope.reverifyUnlockedOfflineScope(actor, revokeWhileReading, new AbortController().signal)).toBe(
      false
    );
    expect(scope.getVerifiedOfflineReadScope()).toBeNull();
  });

  it("rejects malformed actors and invalid identity responses before granting authority", async () => {
    const scope = await import("@/lib/offline/saveVerifiedOfflineReadBatch");
    expect(() => scope.activateVerifiedOfflineReadScope({ companyId: 0, userId })).toThrow(
      "OFFLINE_READ_ACTOR_INVALID"
    );
    expect(() => scope.activateVerifiedOfflineReadScope({ companyId, userId: " " })).toThrow(
      "OFFLINE_READ_ACTOR_INVALID"
    );
    expect(await scope.verifyOfflineReadScope(0)).toBeNull();
    serveIdentity(null, companies);
    expect(await scope.verifyOfflineReadScope(companyId)).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 }))
    );
    expect(await scope.verifyOfflineReadScope(companyId)).toBeNull();
    expect(scope.verifiedTransactionIdentity(actor)).toBeNull();
  });
});

describe("verified cache publication boundaries", () => {
  const actor = { companyId, userId };

  it("reuses an encrypted grant only when the passphrase matches", async () => {
    await prepareOnline();
    const scope = await import("@/lib/offline/saveVerifiedOfflineReadBatch");
    const before = [...store.grants.values()][0];
    scope.lockVerifiedOfflineReadVault();
    expect(await scope.unlockVerifiedOfflineReadVault("incorrect-passphrase")).toBe(false);
    expect(await scope.unlockVerifiedOfflineReadVault(passphrase)).toBe(true);
    await scope.saveVerifiedOfflineReadBatch({ ...actor, snapshots: [{ url: source, body }], total: 1 }, passphrase);
    expect([...store.grants.values()][0].vaultSalt).toBe(before.vaultSalt);
    await scope.saveVerifiedOfflineReadBatch(
      { ...actor, snapshots: [{ url: source, body }], total: 1 },
      "new-strong-device-passphrase"
    );
    expect([...store.grants.values()][0].vaultSalt).not.toBe(before.vaultSalt);
  });

  it("clears only the signed-out user's encrypted page snapshots", async () => {
    const cache = await prepareOnline();
    const [row] = [...store.snapshots.values()];
    const ownKey = "page:v1:own";
    const otherKey = "page:v1:other";
    store.snapshots.set(ownKey, { ...row, key: ownKey });
    store.snapshots.set(otherKey, { ...row, key: otherKey, userId: "other-user" });
    await cache.wipeColdStartAccess(userId);
    expect(store.snapshots.has(ownKey)).toBe(false);
    expect(store.snapshots.has(otherKey)).toBe(true);
    expect(store.snapshots.has(row.key)).toBe(true);
    expect(store.tickets.size).toBe(0);
  });

  it("refuses incomplete, duplicated and mismatched snapshot sets without replacing an existing grant", async () => {
    await prepareOnline();
    const scope = await import("@/lib/offline/saveVerifiedOfflineReadBatch");
    const snapshots = [{ url: source, body }];
    const before = [...store.grants.values()];
    await expect(scope.saveVerifiedOfflineReadBatch({ ...actor, snapshots, total: 2 })).rejects.toThrow(
      "OFFLINE_READ_DATASET_INCOMPLETE"
    );
    await expect(
      scope.saveVerifiedOfflineReadBatch({ ...actor, snapshots: [...snapshots, ...snapshots], total: 2 })
    ).rejects.toThrow("OFFLINE_READ_DATASET_UNVERIFIED");
    await expect(scope.saveVerifiedOfflineReadBatch({ ...actor, companyId: 99, snapshots, total: 1 })).rejects.toThrow(
      "OFFLINE_READ_SCOPE_MISMATCH"
    );
    await expect(scope.saveVerifiedOfflineReadBatch({ ...actor, snapshots, total: 1 })).rejects.toThrow(
      "OFFLINE_VAULT_PROTECTION_REQUIRED"
    );
    expect([...store.grants.values()]).toEqual(before);
  });
});
