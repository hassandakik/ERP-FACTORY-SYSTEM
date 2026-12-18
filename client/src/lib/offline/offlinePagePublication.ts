/**
 * Phase 2 browser page snapshots. Reuses the existing passphrase-protected
 * grant and Dexie store, with a separate hashed representation namespace.
 * Only successful server-authorized JSON GETs are captured; no offline writes.
 */
import { db, type OfflineReadSnapshot } from "../db";
import { getOfflineReadGrant } from "./offlineReadCacheFindColdStartTicket";
import { unlockedVault } from "./saveVerifiedOfflineReadBatch";
import { PREFIX, type PageReadContext, current, matchingGrant } from "./offlinePageContext";
const MAX_ENCRYPTED_BYTES = 48 * 1024 * 1024;
export const MAX_ENTRIES = 300;

export interface AtomicPageResponse {
  context: PageReadContext;
  response: Response;
}

export async function publishPageGeneration(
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
    const candidates = existingRows.filter((r) => !keys.has(r.key)).sort((a, b) => a.cachedAt - b.cachedAt);
    let bytes =
      rowsToPublish.reduce((sum, row) => sum + row.body.length * 2, 0) +
      candidates.reduce((sum, r) => sum + r.body.length * 2, 0);
    const remove: string[] = [];
    let count = candidates.length + rowsToPublish.length;
    for (const candidate of candidates) {
      if (candidate.expiresAt > first.requestedAt && count <= MAX_ENTRIES && bytes <= MAX_ENCRYPTED_BYTES) continue;
      remove.push(candidate.key);
      count--;
      bytes -= candidate.body.length * 2;
    }
    if (count > MAX_ENTRIES || bytes > MAX_ENCRYPTED_BYTES) throw new Error("OFFLINE_PAGE_GENERATION_EXCEEDS_BUDGET");
    await db.offlineReadSnapshots.bulkDelete(remove);
    await db.offlineReadSnapshots.bulkPut(rowsToPublish);
    saved = true;
  });
  return saved;
}
