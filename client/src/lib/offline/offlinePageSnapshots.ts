/**
 * Phase 2 browser page snapshots. Reuses the existing passphrase-protected
 * grant and Dexie store, with a separate hashed representation namespace.
 * Only successful server-authorized JSON GETs are captured; no offline writes.
 */
import { db, type OfflineReadSnapshot } from "../db";
import { getOfflineReadGrant } from "./offlineReadCacheFindColdStartTicket";
import { unlockedVault, wipeColdStartAccess } from "./saveVerifiedOfflineReadBatch";
import { openOfflineVaultBody, sealOfflineVaultBody } from "./secureSnapshotVault";
import { sanitizeOfflineSnapshotBody } from "./sanitizeOfflineSnapshot";
import { REPLAY_HEADERS, readBoundedBody, publishableBody, replayHeaders } from "./offlinePageEnvelope";
import {
  PREFIX,
  MAX_ENTRIES,
  type PageReadContext,
  current,
  mayCapturePage,
  pageKey,
  matchingGrant,
  type AtomicPageResponse,
  mixedGeneration,
  acceptablePageResponse,
  pagesToEvict,
} from "./offlinePageContext";
export { type PageReadContext, pageReadContext, mayCapturePage, type AtomicPageResponse } from "./offlinePageContext";

/** Seal and publish a coherent generation in one IndexedDB transaction. No
 * page from the candidate becomes visible unless every page is accepted. */
export async function savePageResponsesAtomically(entries: readonly AtomicPageResponse[]): Promise<boolean> {
  if (entries.length < 1 || entries.length > MAX_ENTRIES) return false;
  const first = entries[0].context;
  try {
    if (mixedGeneration(entries, first)) return false;
    const state = await matchingGrant(first);
    if (!state) return false;
    const sealed = await sealPageGeneration(entries, state);
    if (!sealed) return false;
    const { rowsToPublish, candidateRevisions } = sealed;
    if (entries.some(({ context }) => !current(context)) || unlockedVault !== state.vault) return false;

    const expectedBodies = await checkPriorPageGeneration(entries, state, rowsToPublish, candidateRevisions);
    if (!expectedBodies) return false;

    return await publishPageGeneration(entries, state, rowsToPublish, expectedBodies);
  } catch {
    return false; /* Offline storage must never fail a live business read. */
  } finally {
    for (const { response } of entries) if (!response.bodyUsed) void response.body?.cancel().catch(() => undefined);
  }
}

/** Best effort single-representation capture for ordinary live reads. */
export async function savePageResponse(context: PageReadContext, response: Response): Promise<boolean> {
  return savePageResponsesAtomically([{ context, response }]);
}

export async function readPageResponse(context: PageReadContext): Promise<Response | null> {
  try {
    const state = await matchingGrant(context);
    if (!state) return null;
    const key = await pageKey(context);
    const row = await db.offlineReadSnapshots.get(key);
    const now = Date.now();
    if (
      !row ||
      row.key !== key ||
      row.url !== key ||
      row.companyId !== context.actor.companyId ||
      row.userId !== context.actor.userId ||
      row.cachedAt > now ||
      row.expiresAt <= now ||
      row.expiresAt > state.grant.expiresAt
    )
      return null;
    const envelope = JSON.parse(await openOfflineVaultBody(row.body, state.vault.vault, row)) as {
      body: string;
      headers: Record<string, string>;
    };
    const final = await matchingGrant(context);
    if (
      !final ||
      final.vault !== state.vault ||
      final.grant.preparedAt !== state.grant.preparedAt ||
      final.grant.expiresAt !== state.grant.expiresAt ||
      typeof envelope.body !== "string"
    )
      return null;
    const headers = new Headers();
    for (const name of REPLAY_HEADERS)
      if (typeof envelope.headers?.[name] === "string") headers.set(name, envelope.headers[name]);
    headers.set("Content-Type", "application/json");
    headers.set("X-ERP-Offline-Snapshot", "1");
    headers.set("X-ERP-Offline-Cached-At", String(row.cachedAt));
    headers.set("X-ERP-Offline-Read-Only", "1");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("erp:offline-page-served", { detail: { cachedAt: row.cachedAt } }));
    }
    return new Response(envelope.body, { status: 200, headers });
  } catch {
    return null;
  }
}

/** A live refusal is never hidden; discard the corresponding stored result. */
export async function discardPageResponse(context: PageReadContext, permissionDenied = false): Promise<void> {
  try {
    const key = await pageKey(context);
    const previous = await db.offlineReadSnapshots.get(key);
    if (!previous) return;
    if (permissionDenied) {
      // A formerly accessible business response is now refused. The user's
      // other prepared views may share the revoked permission; discard this
      // company's grant and cold-start ticket as well as the page snapshots.
      await wipeColdStartAccess(context.actor.userId, context.actor.companyId);
    } else {
      await db.offlineReadSnapshots.delete(key);
    }
  } catch {
    /* best effort */
  }
}

/** Phase 3: only sealed, unexpired, same-actor representations may become
 * candidates for a reviewed background refresh. The catalog independently
 * validates every URL and header before any request is made. */
export async function listOfflineRefreshRecipes(context: PageReadContext, limit = 24): Promise<unknown[]> {
  try {
    const state = await matchingGrant(context);
    if (!state || !mayCapturePage(context)) return [];
    const rows = await db.offlineReadSnapshots
      .where("[companyId+userId]")
      .equals([context.actor.companyId, context.actor.userId])
      .filter(
        (row) =>
          row.key.startsWith(PREFIX) &&
          row.expiresAt > Date.now() &&
          row.expiresAt <= state.grant.expiresAt &&
          row.cachedAt <= Date.now()
      )
      .toArray();
    rows.sort((a, b) => b.cachedAt - a.cachedAt);
    const result: unknown[] = [];
    for (const row of rows.slice(0, limit)) {
      if (!current(context) || unlockedVault !== state.vault) return [];
      try {
        const data = JSON.parse(await openOfflineVaultBody(row.body, state.vault.vault, row)) as {
          representation?: string;
        };
        if (typeof data.representation !== "string") continue;
        const key = await pageKey({ ...context, representation: data.representation });
        if (key === row.key && row.url === key) result.push(JSON.parse(data.representation));
      } catch {
        /* Older or invalid rows cannot authorize a network request. */
      }
    }
    return result;
  } catch {
    return [];
  }
}

async function publishPageGeneration(
  entries: readonly AtomicPageResponse[],
  state: NonNullable<Awaited<ReturnType<typeof matchingGrant>>>,
  rowsToPublish: OfflineReadSnapshot[],
  expectedBodies: Map<string, string | null>
) {
  const first = entries[0].context;
  let saved = false;
  await db.transaction("rw", db.offlineReadSnapshots, db.offlineReadGrants, async () => {
    const latest = await getOfflineReadGrant(first.actor);
    if (
      entries.some(({ context }) => !current(context)) ||
      unlockedVault !== state.vault ||
      latest?.vaultSalt !== state.grant.vaultSalt ||
      latest?.preparedAt !== state.grant.preparedAt ||
      latest?.expiresAt !== state.grant.expiresAt
    )
      return;
    // Transactionally cap each actor's page cache. The original prepared
    // datasets are never evicted by this independent namespace.
    const existingRows = await db.offlineReadSnapshots
      .where("[companyId+userId]")
      .equals([first.actor.companyId, first.actor.userId])
      .filter((r) => r.key.startsWith(PREFIX))
      .toArray();
    const keys = new Set(rowsToPublish.map((row) => row.key));
    // Compare-and-swap the protected keys so a concurrent publisher cannot
    // be overwritten using a stale preflight decision.
    for (const key of keys) {
      const currentRow = existingRows.find((row) => row.key === key);
      if ((currentRow?.body ?? null) !== expectedBodies.get(key)) return;
    }
    if (
      existingRows.some(
        (existing) =>
          keys.has(existing.key) &&
          existing.cachedAt > (rowsToPublish.find((row) => row.key === existing.key)?.cachedAt ?? 0)
      )
    )
      return;
    const remove = pagesToEvict(existingRows, keys, rowsToPublish, first.requestedAt);
    await db.offlineReadSnapshots.bulkDelete(remove);
    await db.offlineReadSnapshots.bulkPut(rowsToPublish);
    saved = true;
  });
  return saved;
}

async function sealPageGeneration(
  entries: readonly AtomicPageResponse[],
  state: NonNullable<Awaited<ReturnType<typeof matchingGrant>>>
) {
  const rowsToPublish: OfflineReadSnapshot[] = [];
  const candidateRevisions = new Map<string, string | null>();
  for (const { context, response } of entries) {
    if (!acceptablePageResponse(context, response)) return null;
    const rawBody = await readBoundedBody(response);
    if (!rawBody) return null;
    const body = sanitizeOfflineSnapshotBody(context.url, rawBody, context.company.companyId ?? undefined);
    const parsed: unknown = JSON.parse(body);
    if (!publishableBody(parsed)) return null;
    const key = await pageKey(context);
    if (
      rowsToPublish.some((row) => row.key === key) ||
      context.requestedAt < state.grant.preparedAt ||
      state.grant.expiresAt <= Date.now()
    )
      return null;
    const row: OfflineReadSnapshot = {
      ...context.actor,
      key,
      url: key,
      body: "",
      cachedAt: context.requestedAt,
      expiresAt: state.grant.expiresAt,
    };
    const headers = replayHeaders(response);
    candidateRevisions.set(key, headers["x-erp-offline-dataset-revision"] ?? null);
    row.body = await sealOfflineVaultBody(
      JSON.stringify({ body, headers, representation: context.representation }),
      state.vault.vault,
      row
    );
    rowsToPublish.push(row);
  }
  return { rowsToPublish, candidateRevisions };
}

async function checkPriorPageGeneration(
  entries: readonly AtomicPageResponse[],
  state: NonNullable<Awaited<ReturnType<typeof matchingGrant>>>,
  rowsToPublish: OfflineReadSnapshot[],
  candidateRevisions: Map<string, string | null>
) {
  // A bounded multi-page preparation is published with one authoritative
  // dataset revision. Do not let a later ordinary page read replace just
  // one member of that generation and leave a mixed dataset behind.
  const expectedBodies = new Map<string, string | null>();
  let protectsRevision = false;
  for (const row of rowsToPublish) {
    const existing = await db.offlineReadSnapshots.get(row.key);
    expectedBodies.set(row.key, existing?.body ?? null);
    if (!existing) continue;
    const envelope = JSON.parse(await openOfflineVaultBody(existing.body, state.vault.vault, existing)) as {
      headers?: Record<string, string>;
    };
    const existingRevision = envelope.headers?.["x-erp-offline-dataset-revision"];
    if (!existingRevision) continue;
    protectsRevision = true;
    if (entries.length === 1 && candidateRevisions.get(row.key) !== existingRevision) return null;
  }
  if (protectsRevision && entries.length > 1) {
    const revisions = new Set(candidateRevisions.values());
    if (revisions.size !== 1 || !revisions.values().next().value) return null;
  }

  return expectedBodies;
}
