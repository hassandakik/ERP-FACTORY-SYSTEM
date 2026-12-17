/**
 * A signed-in user verified for offline work in this tab, from the real
 * modules: the company read scope is selected, `verifyOfflineReadScope` checks
 * the user against identity responses from a stubbed network (the same three
 * the server answers), the passphrase vault is created and unlocked by a real
 * `saveVerifiedOfflineReadBatch`, and the user is cached as `/api/auth/me` in
 * the real query client. Storage is the in-memory IndexedDB of ./memoryOfflineDb.
 */
import { vi } from "vitest";
import { _testOnly_resetCompanyCacheScope, activateCompanyCacheScope } from "@/lib/companyCacheScope";
import { queryClient } from "@/lib/queryClient";
import { saveVerifiedOfflineReadBatch, verifyOfflineReadScope } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import type { OfflineReadActor } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { installMemoryOfflineDb, type MemoryOfflineDb } from "./memoryOfflineDb";

const PASSPHRASE = "verified-browser-actor-passphrase";

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

export async function verifiedBrowserActor(actor: OfflineReadActor, role: string): Promise<MemoryOfflineDb> {
  const store = installMemoryOfflineDb();
  _testOnly_resetCompanyCacheScope();
  activateCompanyCacheScope(actor.companyId);
  const me = { id: actor.userId, currentRole: role, active: true };
  const identity: Record<string, unknown> = {
    "/api/auth/me": me,
    "/api/auth/session-company": { companyId: actor.companyId },
    "/api/user/companies": [{ companyId: actor.companyId, role, companyActive: true }],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input) => {
      const body = identity[String(input)];
      if (body === undefined) throw new Error(`unexpected request ${String(input)}`);
      return json(body);
    })
  );
  try {
    const verified = await verifyOfflineReadScope(actor.companyId);
    if (!verified || verified.userId !== actor.userId) throw new Error("offline identity was not verified");
  } finally {
    vi.unstubAllGlobals();
  }
  await saveVerifiedOfflineReadBatch(
    { ...actor, snapshots: [{ url: "/api/inventory", body: JSON.stringify({ data: [] }) }], total: 1 },
    PASSPHRASE
  );
  queryClient.setQueryData(["/api/auth/me"], me);
  return store;
}
