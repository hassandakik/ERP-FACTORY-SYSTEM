import { db } from "../db";
import { assertCompanyReadSnapshot, type CompanyReadSnapshot } from "../companyCacheScope";
import {
  getOfflineReadGrant,
  COLD_START_WINDOW_MS,
  VAULT_CHECK_VALUE,
  type OfflineReadActor,
} from "./offlineReadCacheFindColdStartTicket";
import {
  getVerifiedOfflineReadScope,
  isColdStartReadOnly,
  unlockedVault,
  verificationVersion,
  reverifyUnlockedOfflineScope,
  issueColdStartTicket,
  revokeOfflineReadScope,
  wipeColdStartAccess,
} from "./saveVerifiedOfflineReadBatch";
import { buildOfflineReadRows, buildOfflineReadGrant } from "./saveVerifiedOfflineReadBatchHelpers";
import {
  OFFLINE_VAULT_SCHEME,
  openOfflineVaultBody,
  sealOfflineVaultBody,
  vaultCheckScope,
} from "./secureSnapshotVault";
import { normalizeOfflineReadUrl } from "./offlineReadPolicy";
import { downloadCompleteOfflineDataset } from "./scopedOfflinePrep";
import { buildPacks } from "../offlinePrepBuildPacks";
import { sanitizeOfflineSnapshotBody } from "./sanitizeOfflineSnapshot";
import { API_PATH_PREFIX, OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { offlineError } from "./offlineError";

const CORE_REFRESH_INTERVAL = 60 * 60 * 1000;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_RUN_BYTES = 32 * 1024 * 1024;
const MAX_REQUESTS = 80;

export type CoreRefreshResult = "fresh" | "updated" | "deferred" | "revoked";

async function boundedJsonResponse(response: Response, limit: number): Promise<{ response: Response; bytes: number }> {
  const reader = response.body?.getReader();
  if (!reader || limit <= 0) throw offlineError("OFFLINE_REFRESH_BODY_UNAVAILABLE");
  let size = 0;
  const decoder = new TextDecoder();
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => undefined);
        throw offlineError("OFFLINE_REFRESH_BUDGET");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { response: new Response(text, { status: response.status, headers: response.headers }), bytes: size };
  } finally {
    reader.releaseLock();
  }
}

function captureRefreshScope(actor: OfflineReadActor, company: CompanyReadSnapshot, signal: AbortSignal) {
  const vault = unlockedVault;
  const version = verificationVersion;
  const current = () => {
    try {
      assertCompanyReadSnapshot(company);
      const verified = getVerifiedOfflineReadScope();
      return (
        !signal.aborted &&
        !isColdStartReadOnly() &&
        verificationVersion === version &&
        unlockedVault === vault &&
        verified?.userId === actor.userId &&
        verified.companyId === actor.companyId
      );
    } catch {
      return false;
    }
  };
  return { vault, current };
}

/** Renew the existing complete prepared generation using the unlocked key.
 * The original generation remains available if any download fails. No cached
 * body can extend its own expiry. All pages require a live company/user stamp. */
export async function refreshPreparedCore(
  actor: OfflineReadActor,
  company: CompanyReadSnapshot,
  transport: typeof fetch,
  signal: AbortSignal,
  force = false
): Promise<CoreRefreshResult> {
  const { vault, current } = captureRefreshScope(actor, company, signal);
  const revoke = async () => {
    if (!current()) return;
    revokeOfflineReadScope();
    await wipeColdStartAccess(actor.userId, actor.companyId);
  };
  try {
    if (!validRefreshVault(vault, actor) || !current()) return "deferred";
    const grant = await getOfflineReadGrant(actor);
    if (!validRefreshGrant(grant, vault.vault.salt)) return "deferred";
    if (!force && Date.now() - grant.preparedAt < CORE_REFRESH_INTERVAL) return "fresh";

    const stored = await db.offlineReadSnapshots
      .where("[companyId+userId]")
      .equals([actor.companyId, actor.userId])
      .filter(
        (row) =>
          normalizeOfflineReadUrl(row.url) === row.url &&
          row.cachedAt === grant.preparedAt &&
          row.expiresAt === grant.expiresAt
      )
      .toArray();
    if (stored.length !== grant.total || stored.length === 0 || !current()) return "deferred";
    const startedAt = Date.now();
    const { fetchCore, wasDenied } = createBoundedCoreTransport(actor, transport, signal, current);
    const snapshots: { url: string; body: string }[] = [];
    try {
      // Download each existing authorized core dataset, including every page.
      for (const row of stored) {
        if (!current()) return "deferred";
        const body = sanitizeOfflineSnapshotBody(row.url, await downloadCompleteOfflineDataset(row.url, fetchCore));
        // A changed page-permission set invalidates the old broad page cache.
        // Require new explicit preparation instead of preserving old access.
        if (row.url === OFFLINE_API.myErpPages) {
          const before = await openOfflineVaultBody(row.body, vault.vault, row);
          if (JSON.stringify(JSON.parse(before)) !== JSON.stringify(JSON.parse(body))) {
            await revoke();
            return "revoked";
          }
        }
        snapshots.push({ url: row.url, body });
      }
    } catch {
      if (wasDenied()) {
        await revoke();
        return "revoked";
      }
      return "deferred";
    }
    if (!(await recheckCoreScope(current, actor, transport, signal))) return "deferred";
    const packSummary = summarizeCorePacks(snapshots, startedAt);
    if (
      !(await publishCoreGeneration({ actor, snapshots, packSummary, startedAt, vault: vault.vault, grant, current }))
    )
      return "deferred";
    if (!current()) return "deferred";
    await issueColdStartTicket();
    window.dispatchEvent(new Event("erp:offline-core-refreshed"));
    return "updated";
  } catch {
    return "deferred";
  }
}

function createBoundedCoreTransport(
  actor: OfflineReadActor,
  transport: typeof fetch,
  signal: AbortSignal,
  current: () => boolean
) {
  let requests = 0,
    totalBytes = 0;
  let denied = false;
  const expected = `${actor.companyId}:${encodeURIComponent(actor.userId)}`;
  const fetchCore: typeof fetch = async (input, init) => {
    if (typeof input !== "string" || !input.startsWith(API_PATH_PREFIX) || !current() || ++requests > MAX_REQUESTS) {
      throw offlineError("OFFLINE_REFRESH_REQUEST_LIMIT");
    }
    const response = await transport(input, {
      ...init,
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      signal,
      headers: { "X-ERP-Offline-Core-Read": "1" },
    });
    if (response.status === 401 || response.status === 403) denied = true;
    if (
      !response.ok ||
      response.redirected ||
      response.headers.has("X-ERP-Offline-Snapshot") ||
      response.headers.get("X-ERP-Offline-Core-Scope") !== expected ||
      !response.headers.get("content-type")?.toLowerCase().includes("application/json")
    ) {
      void response.body?.cancel().catch(() => undefined);
      throw offlineError("OFFLINE_REFRESH_SCOPE_OR_NETWORK");
    }
    const bounded = await boundedJsonResponse(response, Math.min(MAX_RESPONSE_BYTES, MAX_RUN_BYTES - totalBytes));
    totalBytes += bounded.bytes;
    return bounded.response;
  };
  return { fetchCore, wasDenied: () => denied };
}

function summarizeCorePacks(snapshots: { url: string; body: string }[], startedAt: number) {
  const packSummary: Record<string, { label: string; count: number; completedAt: number }> = {};
  for (const pack of buildPacks()) {
    const endpoints = new Set(pack.datasets.map((dataset) => dataset.endpoint));
    const matching = snapshots.filter((snapshot) => endpoints.has(snapshot.url));
    if (!matching.length) continue;
    let count = 0;
    for (const snapshot of matching) {
      const value = JSON.parse(snapshot.body);
      count += Array.isArray(value) ? value.length : Array.isArray(value?.data) ? value.data.length : 1;
    }
    packSummary[pack.id] = { label: pack.id, count, completedAt: startedAt };
  }
  return packSummary;
}

async function publishCoreGeneration({
  actor,
  snapshots,
  packSummary,
  startedAt,
  vault,
  grant,
  current,
}: {
  actor: OfflineReadActor;
  snapshots: { url: string; body: string }[];
  packSummary: ReturnType<typeof summarizeCorePacks>;
  startedAt: number;
  vault: NonNullable<typeof unlockedVault>["vault"];
  grant: NonNullable<Awaited<ReturnType<typeof getOfflineReadGrant>>>;
  current: () => boolean;
}) {
  const batch = { ...actor, snapshots, total: snapshots.length, packSummary };
  const rows = buildOfflineReadRows(batch, startedAt, COLD_START_WINDOW_MS);
  for (const row of rows) row.body = await sealOfflineVaultBody(row.body, vault, row);
  const vaultCheck = await sealOfflineVaultBody(
    VAULT_CHECK_VALUE,
    vault,
    vaultCheckScope(actor, startedAt, startedAt + COLD_START_WINDOW_MS)
  );
  const next = buildOfflineReadGrant(
    batch,
    rows,
    { vault: vault, vaultCheck, preparationLedger: undefined }, // No per-dataset scope re-verification: no ledger.
    startedAt,
    COLD_START_WINDOW_MS
  );
  if (!current()) return false;
  // Compare-and-swap so two tabs, logout, or a manual new preparation cannot
  // cause the old background job to overwrite a newer generation.
  await db.transaction("rw", db.offlineReadSnapshots, db.offlineReadGrants, async () => {
    const latest = await getOfflineReadGrant(actor);
    if (
      !current() ||
      latest?.preparedAt !== grant.preparedAt ||
      latest?.vaultSalt !== grant.vaultSalt ||
      latest?.expiresAt !== grant.expiresAt
    ) {
      throw offlineError("OFFLINE_REFRESH_GENERATION_CHANGED");
    }
    await db.offlineReadSnapshots.bulkPut(rows);
    await db.offlineReadGrants.put(next);
    if (!current()) throw offlineError("OFFLINE_REFRESH_SCOPE_CHANGED");
  });
  return true;
}

function validRefreshGrant(
  grant: Awaited<ReturnType<typeof getOfflineReadGrant>>,
  salt: string
): grant is NonNullable<typeof grant> {
  return !(
    !grant ||
    grant.status !== "ready" ||
    grant.protection !== OFFLINE_VAULT_SCHEME ||
    grant.vaultSalt !== salt ||
    grant.expiresAt <= Date.now()
  );
}

function validRefreshVault(vault: typeof unlockedVault, actor: OfflineReadActor): vault is NonNullable<typeof vault> {
  return !!vault && vault.userId === actor.userId && vault.companyId === actor.companyId;
}

async function recheckCoreScope(
  current: () => boolean,
  actor: OfflineReadActor,
  transport: typeof fetch,
  signal: AbortSignal
) {
  return current() && (await reverifyUnlockedOfflineScope(actor, transport, signal)) && current();
}
