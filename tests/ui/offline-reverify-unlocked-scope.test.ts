// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Dexie builds (lazy) query objects only when IDBKeyRange exists; node has
// none. Every method that would execute against IndexedDB is spied below.
vi.hoisted(() => vi.stubGlobal("IDBKeyRange", class {}));
import Dexie from "dexie";
import { db, type OfflineColdStartTicket, type OfflineReadGrant, type OfflineReadSnapshot } from "@/lib/db";
import { offlineReadinessKey } from "@/lib/offline/offlineReadPolicy";
import {
  activateVerifiedOfflineReadScope,
  getVerifiedOfflineReadScope,
  isColdStartReadOnly,
  revokeOfflineReadScope,
  reverifyUnlockedOfflineScope,
  saveVerifiedOfflineReadBatch,
  unlockedVault,
  verifiedScope,
  verifiedTransactionIdentity,
  verifyOfflineReadScope,
  wipeColdStartAccess,
} from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { installMemoryDexie } from "./dexieMemoryTables";

/**
 * A background refresh of an unlocked offline cache must get live
 * authorization again. A transient failure keeps the unlocked key; a server
 * that says the session or the account's access is gone removes it, and so
 * does any change to the identity the cache was prepared under. The verified
 * scope, the passphrase vault (WebCrypto) and the cold-start ticket are real;
 * only IndexedDB is replaced by memory-backed spies on the real Dexie tables.
 */
const actor = { companyId: 7, userId: "u-1" };
const PASSPHRASE = "correct horse battery staple";
const user = { id: "u-1", active: true, role: "Admin", currentCompanyId: 7, assignedLocationId: 3 };
const selected = { companyId: 7 };
const membership = {
  id: 11,
  userId: "u-1",
  companyId: 7,
  companyActive: true,
  companyType: "erp",
  role: "Admin",
  createdAt: "2026-06-15T10:00:00.000Z",
};
const otherMembership = { ...membership, id: 12, companyId: 9, role: "Viewer" };

type Identity = { user: unknown; selected: unknown; assignments: unknown };
const liveIdentity = (): Identity => ({ user, selected, assignments: [membership, otherMembership] });

const rows = new Map<string, OfflineReadSnapshot>();
const grants = new Map<string, OfflineReadGrant>();
const tickets = new Map<string, OfflineColdStartTicket>();

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), { status: 200, ...init });
}

/** The cloud's identity endpoints, answering `identity` unless a status or header is forced. */
function identityServer(identity: Identity, init: ResponseInit = {}) {
  const urls: string[] = [];
  const transport = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    if (url === "/api/auth/me") return json(identity.user, init);
    if (url === "/api/auth/session-company") return json(identity.selected, init);
    if (url === "/api/user/companies") return json(identity.assignments, init);
    return new Response("not found", { status: 404 });
  });
  const fetchTransport: typeof fetch = transport;
  return { transport: fetchTransport, urls, calls: transport };
}

/** Verify online, prepare an encrypted cache and unlock it, as Phase 2 does. */
async function prepareUnlockedCache(identity: Identity = liveIdentity()) {
  vi.spyOn(globalThis, "fetch").mockImplementation(identityServer(identity).transport);
  expect(await verifyOfflineReadScope(actor.companyId)).toEqual(actor);
  await saveVerifiedOfflineReadBatch(
    { ...actor, snapshots: [{ url: "/api/inventory", body: JSON.stringify({ data: [] }) }], total: 1 },
    PASSPHRASE
  );
  expect(unlockedVault).toMatchObject(actor);
  expect(tickets.has(offlineReadinessKey(actor.companyId, actor.userId))).toBe(true);
}

/** The unlocked key and the cold-start ticket stay; the refresh simply did not happen. */
function expectStillUnlocked() {
  expect(getVerifiedOfflineReadScope()).toEqual(actor);
  expect(unlockedVault).toMatchObject(actor);
  expect(tickets.size).toBe(1);
}

/** The refresh learned the access is gone: scope, key, ticket and grant are removed. */
function expectRevoked() {
  expect(getVerifiedOfflineReadScope()).toBeNull();
  expect(unlockedVault).toBeNull();
  expect(tickets.size).toBe(0);
  expect(grants.has(offlineReadinessKey(actor.companyId, actor.userId))).toBe(false);
}

beforeEach(() => {
  rows.clear();
  grants.clear();
  tickets.clear();
  const storage = installMemoryDexie();
  storage.memoryTable(db.offlineReadSnapshots, rows, (row) => row.key);
  storage.memoryTable(db.offlineReadGrants, grants, (row) => row.key);
  storage.memoryTable(db.offlineColdStartTickets, tickets, (row) => row.key);
  vi.spyOn(db.offlineColdStartTickets, "toArray").mockImplementation(() =>
    Dexie.Promise.resolve(structuredClone([...tickets.values()]))
  );
});

afterEach(() => {
  revokeOfflineReadScope();
  vi.restoreAllMocks();
});

describe("live verification before an offline cache is prepared", () => {
  it("verifies the session, company and assignment, and keeps the identity for writes", async () => {
    const server = identityServer(liveIdentity());
    vi.spyOn(globalThis, "fetch").mockImplementation(server.transport);
    expect(await verifyOfflineReadScope(7)).toEqual(actor);
    expect(server.urls.sort()).toEqual(["/api/auth/me", "/api/auth/session-company", "/api/user/companies"]);
    expect(verifiedTransactionIdentity(actor)).toEqual({
      "/api/auth/me": user,
      "/api/auth/session-company": selected,
      "/api/user/companies": [membership, otherMembership],
    });
    // Another account or company never borrows that identity.
    expect(verifiedTransactionIdentity({ companyId: 9, userId: "u-1" })).toBeNull();
    expect(verifiedTransactionIdentity({ companyId: 7, userId: "u-2" })).toBeNull();
  });

  it("refuses an invalid company without asking the server", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await verifyOfflineReadScope(0)).toBeNull();
    expect(await verifyOfflineReadScope(1.5)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not verify from a failed, redirected or offline-snapshot identity response", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(identityServer(liveIdentity(), { status: 503 }).transport);
    expect(await verifyOfflineReadScope(7)).toBeNull();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      identityServer(liveIdentity(), { headers: { "X-ERP-Offline-Snapshot": "1" } }).transport
    );
    expect(await verifyOfflineReadScope(7)).toBeNull();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await verifyOfflineReadScope(7)).toBeNull();
    expect(getVerifiedOfflineReadScope()).toBeNull();
  });

  it("does not verify a session whose selected company is another one", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      identityServer({ ...liveIdentity(), selected: { companyId: 9 } }).transport
    );
    expect(await verifyOfflineReadScope(7)).toBeNull();
    expect(getVerifiedOfflineReadScope()).toBeNull();
  });

  it("wipes this laptop's cold-start key when the server says the account left the company", async () => {
    await prepareUnlockedCache();
    vi.spyOn(globalThis, "fetch").mockImplementation(
      identityServer({ ...liveIdentity(), assignments: [otherMembership] }).transport
    );
    expect(await verifyOfflineReadScope(7)).toBeNull();
    expectRevoked();
  });

  it("refuses an actor without a positive company or a user", () => {
    expect(() => activateVerifiedOfflineReadScope({ companyId: -1, userId: "u-1" })).toThrow(
      "OFFLINE_READ_ACTOR_INVALID"
    );
    expect(() => activateVerifiedOfflineReadScope({ companyId: 7, userId: "  " })).toThrow(
      "OFFLINE_READ_ACTOR_INVALID"
    );
  });
});

describe("preparing and signing out", () => {
  const save = (snapshots: Array<{ url: string; body: string }>, total = snapshots.length) =>
    saveVerifiedOfflineReadBatch({ ...actor, snapshots, total }, PASSPHRASE);

  it("refuses an incomplete, duplicated or non-JSON download and stores nothing", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(identityServer(liveIdentity()).transport);
    await verifyOfflineReadScope(7);
    const page = { url: "/api/inventory", body: "{}" };
    await expect(save([page], 2)).rejects.toThrow("OFFLINE_READ_DATASET_INCOMPLETE");
    await expect(save([], 0)).rejects.toThrow("OFFLINE_READ_DATASET_INCOMPLETE");
    await expect(save([page, page])).rejects.toThrow("OFFLINE_READ_DATASET_UNVERIFIED");
    await expect(save([{ url: "/api/inventory", body: "<html>" }])).rejects.toThrow(SyntaxError);
    expect(rows.size).toBe(0);
    expect(grants.size).toBe(0);
  });

  it("removes this account's tickets and saved pages on sign-out, and keeps other users' pages", async () => {
    await prepareUnlockedCache();
    const page = (userId: string, key: string): OfflineReadSnapshot => ({
      key,
      userId,
      companyId: 7,
      url: "/api/daybook",
      body: "sealed",
      cachedAt: 1,
      expiresAt: 2,
    });
    rows.set("page:v1:mine", page("u-1", "page:v1:mine"));
    rows.set("page:v1:theirs", page("u-2", "page:v1:theirs"));
    vi.spyOn(db.offlineReadSnapshots, "filter").mockImplementation((keep) => {
      const collection = db.offlineReadSnapshots.toCollection();
      vi.spyOn(collection, "delete").mockImplementation(() => {
        const doomed = [...rows.values()].filter((row) => keep(row));
        doomed.forEach((row) => rows.delete(row.key));
        return Dexie.Promise.resolve(doomed.length);
      });
      return collection;
    });
    await wipeColdStartAccess("u-1");
    expect(tickets.size).toBe(0);
    expect(rows.has("page:v1:mine")).toBe(false);
    expect(rows.has("page:v1:theirs")).toBe(true);
    // The prepared (non-page) data and its grant wait for the next sign-in's verification.
    expect(grants.size).toBe(1);
    expect(getVerifiedOfflineReadScope()).toBeNull();
    expect(unlockedVault).toBeNull();
  });
});

describe("reverifying an unlocked cache during a background refresh", () => {
  it("renews the scope when the live identity is unchanged, ignoring incidental timestamps", async () => {
    await prepareUnlockedCache();
    const before = verifiedScope?.expiresAt ?? 0;
    vi.setSystemTime(Date.now() + 60_000);
    const server = identityServer({
      ...liveIdentity(),
      assignments: [{ ...membership, createdAt: "2026-06-15T10:01:00.000Z" }, otherMembership],
    });
    expect(await reverifyUnlockedOfflineScope(actor, server.transport, new AbortController().signal)).toBe(true);
    expect(server.calls).toHaveBeenCalledTimes(3);
    for (const [, init] of server.calls.mock.calls) {
      expect(init).toMatchObject({ method: "GET", credentials: "include", cache: "no-store", redirect: "error" });
    }
    expect(verifiedScope?.expiresAt).toBeGreaterThan(before);
    expectStillUnlocked();
    expect(verifiedTransactionIdentity(actor)?.["/api/user/companies"]).toEqual([
      { ...membership, createdAt: "2026-06-15T10:01:00.000Z" },
      otherMembership,
    ]);
  });

  it.each([401, 403])("removes the key and ticket when the server answers %s", async (status) => {
    await prepareUnlockedCache();
    const server = identityServer(liveIdentity(), { status });
    expect(await reverifyUnlockedOfflineScope(actor, server.transport, new AbortController().signal)).toBe(false);
    expectRevoked();
  });

  it("keeps the key through a server error, an offline snapshot answer or a network failure", async () => {
    await prepareUnlockedCache();
    const signal = new AbortController().signal;
    expect(
      await reverifyUnlockedOfflineScope(actor, identityServer(liveIdentity(), { status: 502 }).transport, signal)
    ).toBe(false);
    expectStillUnlocked();
    const snapshot = identityServer(liveIdentity(), { headers: { "X-ERP-Offline-Snapshot": "1" } });
    expect(await reverifyUnlockedOfflineScope(actor, snapshot.transport, signal)).toBe(false);
    expectStillUnlocked();
    const offline: typeof fetch = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await reverifyUnlockedOfflineScope(actor, offline, signal)).toBe(false);
    expectStillUnlocked();
  });

  it.each([
    ["the account is disabled", { ...liveIdentity(), user: { ...user, active: false } }],
    ["the account left the company", { ...liveIdentity(), assignments: [otherMembership] }],
    ["the company was deactivated", { ...liveIdentity(), assignments: [{ ...membership, companyActive: false }] }],
    ["the session belongs to another user", { ...liveIdentity(), user: { ...user, id: "u-2" } }],
    ["the session selected another company", { ...liveIdentity(), selected: { companyId: 9 } }],
    ["the role changed", { ...liveIdentity(), user: { ...user, role: "Viewer" } }],
    ["the assigned location changed", { ...liveIdentity(), user: { ...user, assignedLocationId: 4 } }],
    [
      "the company membership's role changed",
      { ...liveIdentity(), assignments: [{ ...membership, role: "Viewer" }, otherMembership] },
    ],
    ["the user response is not an object", { ...liveIdentity(), user: null }],
    ["the assignments are not a list", { ...liveIdentity(), assignments: { companyId: 7 } }],
  ])("requires a fresh preparation when %s", async (_case, identity) => {
    await prepareUnlockedCache();
    const server = identityServer(identity);
    expect(await reverifyUnlockedOfflineScope(actor, server.transport, new AbortController().signal)).toBe(false);
    expectRevoked();
  });

  it("does not ask the server without an unlocked, live, matching scope or after an abort", async () => {
    const server = identityServer(liveIdentity());
    const signal = new AbortController().signal;
    // Nothing verified yet.
    expect(await reverifyUnlockedOfflineScope(actor, server.transport, signal)).toBe(false);
    // Verified but the cache is still locked.
    vi.spyOn(globalThis, "fetch").mockImplementation(server.transport);
    await verifyOfflineReadScope(7);
    server.calls.mockClear();
    expect(await reverifyUnlockedOfflineScope(actor, server.transport, signal)).toBe(false);
    await prepareUnlockedCache();
    server.calls.mockClear();
    // Another account or company.
    expect(await reverifyUnlockedOfflineScope({ ...actor, userId: "u-2" }, server.transport, signal)).toBe(false);
    expect(await reverifyUnlockedOfflineScope({ ...actor, companyId: 9 }, server.transport, signal)).toBe(false);
    // An aborted refresh.
    const aborted = new AbortController();
    aborted.abort();
    expect(await reverifyUnlockedOfflineScope(actor, server.transport, aborted.signal)).toBe(false);
    expect(server.calls).not.toHaveBeenCalled();
    expectStillUnlocked();
    // An expired scope.
    vi.setSystemTime(Date.now() + 9 * 60 * 60 * 1000);
    expect(await reverifyUnlockedOfflineScope(actor, server.transport, signal)).toBe(false);
    expect(server.calls).not.toHaveBeenCalled();
  });

  it("never renews a read-only cold-start scope", async () => {
    await prepareUnlockedCache();
    if (!verifiedScope) throw new Error("verified scope missing");
    verifiedScope.coldStart = true;
    expect(isColdStartReadOnly()).toBe(true);
    const server = identityServer(liveIdentity());
    expect(await reverifyUnlockedOfflineScope(actor, server.transport, new AbortController().signal)).toBe(false);
    expect(server.calls).not.toHaveBeenCalled();
  });

  it("drops an answer that arrives after the refresh was aborted, without revoking", async () => {
    await prepareUnlockedCache();
    const controller = new AbortController();
    const server = identityServer(liveIdentity(), { status: 401 });
    const slow: typeof fetch = async (input, init) => {
      controller.abort();
      return server.transport(input, init);
    };
    expect(await reverifyUnlockedOfflineScope(actor, slow, controller.signal)).toBe(false);
    expectStillUnlocked();
  });

  it("does not touch a newer verification that replaced the scope while the refresh was reading", async () => {
    await prepareUnlockedCache();
    const server = identityServer({ ...liveIdentity(), user: { ...user, role: "Viewer" } });
    let replaced = false;
    const racing: typeof fetch = async (input, init) => {
      const response = await server.transport(input, init);
      return new Proxy(response, {
        get(target, key) {
          if (key !== "json") return Reflect.get(target, key, target);
          return async () => {
            if (!replaced) {
              replaced = true;
              activateVerifiedOfflineReadScope(actor);
            }
            return target.json();
          };
        },
      });
    };
    expect(await reverifyUnlockedOfflineScope(actor, racing, new AbortController().signal)).toBe(false);
    // The newer scope stays verified; nothing was wiped on behalf of the stale refresh.
    expect(getVerifiedOfflineReadScope()).toEqual(actor);
    expect(tickets.size).toBe(1);
  });
});
