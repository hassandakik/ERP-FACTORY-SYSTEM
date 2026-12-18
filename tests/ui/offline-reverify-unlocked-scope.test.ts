/**
 * A Phase 3 refresh re-checks the live identity of a tab that is verified and
 * has its offline vault unlocked. It keeps the key across a transient network
 * failure, extends the scope when nothing access-bearing changed, and revokes
 * the scope (wiping that company's cold-start key) when the server says the
 * user lost access or their role changed. Real modules on in-memory IndexedDB.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getVerifiedOfflineReadScope,
  reverifyUnlockedOfflineScope,
  revokeOfflineReadScope,
  unlockedVault,
  verifiedScope,
} from "@/lib/offline/saveVerifiedOfflineReadBatch";
import type { MemoryOfflineDb } from "./offline/memoryOfflineDb";
import { verifiedBrowserActor } from "./offline/verifiedBrowserActor";

const actor = { companyId: 12, userId: "refresh-user" };
const role = "Cashier";

type Identity = Record<string, unknown>;

function liveIdentity(overrides: Partial<{ me: unknown; session: unknown; companies: unknown }> = {}): Identity {
  return {
    "/api/auth/me": overrides.me ?? { id: actor.userId, currentRole: role, active: true },
    "/api/auth/session-company": overrides.session ?? { companyId: actor.companyId },
    "/api/user/companies": overrides.companies ?? [{ companyId: actor.companyId, role, companyActive: true }],
  };
}

function transportFor(identity: Identity, init: ResponseInit = { status: 200 }) {
  return vi.fn<typeof fetch>(async (input) => new Response(JSON.stringify(identity[String(input)]), init));
}

let store: MemoryOfflineDb;

beforeEach(async () => {
  store = await verifiedBrowserActor(actor, role);
});

afterEach(() => {
  revokeOfflineReadScope();
  vi.useRealTimers();
});

describe("reverifyUnlockedOfflineScope", () => {
  it("extends the verified scope and keeps the unlocked vault when the live identity is unchanged", async () => {
    const scopeBefore = verifiedScope;
    const vaultBefore = unlockedVault;
    const expiresBefore = scopeBefore?.expiresAt ?? 0;
    await new Promise((resolve) => setTimeout(resolve, 5));
    const transport = transportFor(liveIdentity());

    expect(await reverifyUnlockedOfflineScope(actor, transport, new AbortController().signal)).toBe(true);

    expect(transport).toHaveBeenCalledTimes(3);
    expect(transport.mock.calls.map(([url]) => String(url))).toEqual([
      "/api/auth/me",
      "/api/auth/session-company",
      "/api/user/companies",
    ]);
    expect(verifiedScope).toBe(scopeBefore);
    expect(unlockedVault).toBe(vaultBefore);
    expect(verifiedScope?.expiresAt ?? 0).toBeGreaterThan(expiresBefore);
  });

  it("ignores non-matching and empty company rows when comparing the membership", async () => {
    const companies = [
      null,
      "x",
      { companyId: 99, role: "Admin" },
      { companyId: actor.companyId, role, companyActive: true },
    ];
    const transport = transportFor(liveIdentity({ companies }));
    expect(await reverifyUnlockedOfflineScope(actor, transport, new AbortController().signal)).toBe(true);
  });

  it("revokes the scope and wipes the company's cold-start key when the server answers 401", async () => {
    expect(store.offlineColdStartTickets.rows.size).toBe(1);
    const transport = transportFor(liveIdentity(), { status: 401 });

    expect(await reverifyUnlockedOfflineScope(actor, transport, new AbortController().signal)).toBe(false);

    expect(getVerifiedOfflineReadScope()).toBeNull();
    expect(unlockedVault).toBeNull();
    expect(store.offlineColdStartTickets.rows.size).toBe(0);
    expect(store.offlineReadGrants.rows.size).toBe(0);
  });

  it("keeps the scope and key on a server error or a network failure", async () => {
    const failing = transportFor(liveIdentity(), { status: 503 });
    expect(await reverifyUnlockedOfflineScope(actor, failing, new AbortController().signal)).toBe(false);
    expect(getVerifiedOfflineReadScope()).toEqual(actor);

    const offline = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await reverifyUnlockedOfflineScope(actor, offline, new AbortController().signal)).toBe(false);
    expect(getVerifiedOfflineReadScope()).toEqual(actor);
    expect(unlockedVault).not.toBeNull();
  });

  it("does not trust a served offline snapshot as a live answer", async () => {
    const transport = vi.fn<typeof fetch>(
      async (input) =>
        new Response(JSON.stringify(liveIdentity()[String(input)]), {
          status: 200,
          headers: { "X-ERP-Offline-Snapshot": "1" },
        })
    );
    expect(await reverifyUnlockedOfflineScope(actor, transport, new AbortController().signal)).toBe(false);
    expect(getVerifiedOfflineReadScope()).toEqual(actor);
  });

  it.each([
    ["the user was disabled", { me: { id: actor.userId, currentRole: role, active: false } }],
    ["the user left the company", { companies: [] }],
    ["another company is selected", { session: { companyId: 13 } }],
    ["the user's role changed", { me: { id: actor.userId, currentRole: "Admin", active: true } }],
    ["the company role changed", { companies: [{ companyId: actor.companyId, role: "Admin", companyActive: true }] }],
  ])("revokes the scope when %s", async (_case, overrides) => {
    const transport = transportFor(liveIdentity(overrides));
    expect(await reverifyUnlockedOfflineScope(actor, transport, new AbortController().signal)).toBe(false);
    expect(getVerifiedOfflineReadScope()).toBeNull();
    expect(store.offlineColdStartTickets.rows.size).toBe(0);
  });

  it("refuses without asking the server for another actor, an aborted refresh or an expired scope", async () => {
    const transport = transportFor(liveIdentity());
    const aborted = new AbortController();
    aborted.abort();
    expect(
      await reverifyUnlockedOfflineScope({ ...actor, userId: "other" }, transport, new AbortController().signal)
    ).toBe(false);
    expect(await reverifyUnlockedOfflineScope(actor, transport, aborted.signal)).toBe(false);
    if (verifiedScope) verifiedScope.expiresAt = Date.now() - 1;
    expect(await reverifyUnlockedOfflineScope(actor, transport, new AbortController().signal)).toBe(false);
    expect(transport).not.toHaveBeenCalled();
  });

  it("drops a refresh whose scope was revoked while the request was in flight, without wiping again", async () => {
    const identity = liveIdentity();
    const transport = vi.fn<typeof fetch>(async (input) => {
      revokeOfflineReadScope();
      return new Response(JSON.stringify(identity[String(input)]), { status: 401 });
    });
    expect(await reverifyUnlockedOfflineScope(actor, transport, new AbortController().signal)).toBe(false);
    expect(getVerifiedOfflineReadScope()).toBeNull();
    // The revocation did not wipe the ticket; a stale refresh must not either.
    expect(store.offlineColdStartTickets.rows.size).toBe(1);
  });

  it("drops a refresh aborted while reading the response bodies", async () => {
    const controller = new AbortController();
    const identity = liveIdentity();
    const transport = vi.fn<typeof fetch>(async (input) => {
      const response = new Response(JSON.stringify(identity[String(input)]), { status: 200 });
      const json = response.json.bind(response);
      response.json = async () => {
        controller.abort();
        return json();
      };
      return response;
    });
    expect(await reverifyUnlockedOfflineScope(actor, transport, controller.signal)).toBe(false);
    expect(getVerifiedOfflineReadScope()).toEqual(actor);
  });
});
