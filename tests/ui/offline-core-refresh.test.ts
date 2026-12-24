/** Renewing the prepared offline copy in the background: a new copy replaces the old one only when it is complete. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activateCompanyCacheScope, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { refreshPreparedCore } from "@/lib/offline/offlineCoreRefresh";
import { revokeOfflineReadScope, saveVerifiedOfflineReadBatch } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { getOfflineReadGrant } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { verifiedBrowserActor } from "./offline/verifiedBrowserActor";
import type { MemoryOfflineDb } from "./offline/memoryOfflineDb";

const actor = { companyId: 7, userId: "u-1" };
const PASSPHRASE = "a long enough passphrase";
const SCOPE = { "Content-Type": "application/json", "X-ERP-Offline-Core-Scope": "7:u-1" };
let store: MemoryOfflineDb;
let pages: string[];
const answers = new Map<string, () => Response>();

const transport: typeof fetch = async (input) => {
  const make = answers.get(String(input));
  if (!make) throw new TypeError("network lost " + String(input));
  return make();
};
const serve = (url: string, body: unknown, headers: Record<string, string> = SCOPE, status = 200) =>
  answers.set(url, () => new Response(JSON.stringify(body), { status, headers }));
const refresh = (force = true, signal = new AbortController().signal) =>
  refreshPreparedCore(actor, captureCompanyReadSnapshot(), transport, signal, force);
const grant = async () => {
  const saved = await getOfflineReadGrant(actor);
  if (!saved) throw new Error("no prepared copy");
  return saved;
};

beforeEach(async () => {
  answers.clear();
  pages = ["/daybook", "/stock"];
  store = await verifiedBrowserActor(actor, "Admin");
  await saveVerifiedOfflineReadBatch(
    {
      ...actor,
      snapshots: [
        { url: "/api/my-erp-pages", body: JSON.stringify(pages) },
        { url: "/api/customers", body: JSON.stringify([{ id: 1, name: "Old" }]) },
      ],
      total: 2,
    },
    PASSPHRASE
  );
  serve("/api/my-erp-pages", pages);
  serve("/api/customers", [{ id: 1 }, { id: 2 }]);
  serve("/api/auth/me", { id: "u-1", currentRole: "Admin", active: true });
  serve("/api/auth/session-company", { companyId: 7 });
  serve("/api/user/companies", [{ companyId: 7, role: "Admin", companyActive: true }]);
});
afterEach(() => {
  revokeOfflineReadScope();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("background refresh of the offline copy", () => {
  it("replaces the whole copy and announces it", async () => {
    const before = await grant();
    const announced = vi.fn();
    window.addEventListener("erp:offline-core-refreshed", announced, { once: true });
    vi.spyOn(Date, "now").mockReturnValue(before.preparedAt + 5000);
    expect(await refresh()).toBe("updated");
    const after = await grant();
    expect(after.preparedAt).toBe(before.preparedAt + 5000);
    expect(after.total).toBe(2);
    expect(Object.values(JSON.parse(after.packSummary ?? "{}"))).toEqual(
      expect.arrayContaining([expect.objectContaining({ count: 2 })])
    );
    expect(announced).toHaveBeenCalledTimes(1);
  });

  it("leaves a copy under an hour old alone unless asked", async () => {
    const saves = store.offlineReadSnapshots.bulkPuts.length;
    expect(await refresh(false)).toBe("fresh");
    expect(store.offlineReadSnapshots.bulkPuts).toHaveLength(saves);
  });

  it.each([
    ["the connection drops", () => answers.delete("/api/customers")],
    [
      "the server answers for someone else",
      () => serve("/api/customers", [], { ...SCOPE, "X-ERP-Offline-Core-Scope": "7:u-2" }),
    ],
    ["the answer is not data", () => serve("/api/customers", [], { ...SCOPE, "Content-Type": "text/html" })],
    ["the server is failing", () => serve("/api/customers", {}, SCOPE, 500)],
    ["the answer is too large", () => serve("/api/customers", ["x".repeat(9 * 1024 * 1024)])],
    ["the answer has no body", () => answers.set("/api/customers", () => new Response(null, { headers: SCOPE }))],
  ])("keeps the old copy when %s", async (_reason, change) => {
    const before = await grant();
    change();
    expect(await refresh()).toBe("deferred");
    expect((await grant()).preparedAt).toBe(before.preparedAt);
  });

  it("removes the copy when access was taken away or the allowed pages changed", async () => {
    serve("/api/customers", {}, SCOPE, 403);
    expect(await refresh()).toBe("revoked");
    expect(await getOfflineReadGrant(actor)).toBeFalsy();
  });

  it("asks for a new preparation when the allowed pages changed", async () => {
    serve("/api/my-erp-pages", ["/daybook"]);
    expect(await refresh()).toBe("revoked");
    expect(await getOfflineReadGrant(actor)).toBeFalsy();
  });

  it("keeps the old copy when the company is switched during the download", async () => {
    const before = await grant();
    answers.set("/api/customers", () => {
      activateCompanyCacheScope(9);
      return new Response("[]", { headers: SCOPE });
    });
    expect(await refresh()).toBe("deferred");
    expect((await grant()).preparedAt).toBe(before.preparedAt);
  });

  it("does nothing once stopped, locked or missing a saved page", async () => {
    const stopped = new AbortController();
    stopped.abort();
    expect(await refresh(true, stopped.signal)).toBe("deferred");
    const saved = [...store.offlineReadSnapshots.rows.keys()].at(-1);
    store.offlineReadSnapshots.rows.delete(String(saved));
    expect(await refresh()).toBe("deferred");
    revokeOfflineReadScope();
    expect(await refresh()).toBe("deferred");
  });
});
