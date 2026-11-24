// Extracted from ./saveVerifiedOfflineReadBatch.ts: building, sealing and storing one verified read batch.
import { offlineError } from "./offlineError";
import {
  deriveOfflineVaultKey,
  OFFLINE_VAULT_SCHEME,
  type OfflineVaultKey,
  sealOfflineVaultBody,
  vaultCheckScope,
} from "./secureSnapshotVault";
import { db, type OfflineReadGrant, type OfflineReadSnapshot } from "../db";
import { normalizeOfflineReadUrl, offlineReadinessKey, offlineReadKey } from "./offlineReadPolicy";
import { VAULT_CHECK_VALUE, type ReadBatchInput } from "./offlineReadCacheFindColdStartTicket";

export interface SealedReadBatch {
  vault: OfflineVaultKey | null;
  vaultCheck: string | undefined;
}

/** One snapshot row per normalized, unique URL; incomplete datasets and non-JSON payloads are rejected. */
export function buildOfflineReadSnapshotRows(
  input: ReadBatchInput,
  now: number,
  lifetime: number
): OfflineReadSnapshot[] {
  if (input.snapshots.length !== input.total || input.total === 0) {
    throw offlineError("OFFLINE_READ_DATASET_INCOMPLETE");
  }
  const seen = new Set<string>();
  return input.snapshots.map(({ url, body }) => {
    if (normalizeOfflineReadUrl(url) !== url || seen.has(url)) {
      throw offlineError("OFFLINE_READ_DATASET_UNVERIFIED");
    }
    seen.add(url);
    // Reject incomplete or non-JSON payloads; no "ready" timestamp for them.
    JSON.parse(body);
    return {
      key: offlineReadKey(input.companyId, input.userId, url),
      userId: input.userId,
      companyId: input.companyId,
      url,
      body,
      cachedAt: now,
      expiresAt: now + lifetime,
    };
  });
}

/**
 * Perform all expensive PBKDF2 and AES-GCM work BEFORE the IndexedDB
 * transaction; Dexie transactions must not wait on unrelated async crypto.
 */
export async function sealOfflineReadSnapshotRows(
  rows: OfflineReadSnapshot[],
  passphrase: string | undefined,
  input: ReadBatchInput,
  now: number,
  lifetime: number
): Promise<SealedReadBatch> {
  let vault: OfflineVaultKey | null = null;
  let vaultCheck: string | undefined;
  if (passphrase !== undefined) {
    vault = await deriveOfflineVaultKey(passphrase);
    for (const row of rows) {
      row.body = await sealOfflineVaultBody(row.body, vault, row);
    }
    vaultCheck = await sealOfflineVaultBody(VAULT_CHECK_VALUE, vault, vaultCheckScope(input, now, now + lifetime));
  }
  return { vault, vaultCheck };
}

export function buildReadyOfflineReadGrant(
  input: ReadBatchInput,
  completed: number,
  { vault, vaultCheck }: SealedReadBatch,
  now: number,
  lifetime: number
): OfflineReadGrant {
  return {
    key: offlineReadinessKey(input.companyId, input.userId),
    userId: input.userId,
    companyId: input.companyId,
    status: "ready",
    preparedAt: now,
    expiresAt: now + lifetime,
    completed,
    total: input.total,
    errors: "[]",
    packSummary: JSON.stringify(input.packSummary ?? {}),
    protection: vault ? OFFLINE_VAULT_SCHEME : undefined,
    vaultSalt: vault?.salt,
    vaultCheck,
  };
}

/** Promote the rows and grant atomically; an encrypted cache is never replaced by a plain one. */
export async function storeOfflineReadBatch(
  rows: OfflineReadSnapshot[],
  grant: OfflineReadGrant,
  vault: OfflineVaultKey | null
): Promise<void> {
  await db.transaction("rw", db.offlineReadSnapshots, db.offlineReadGrants, async () => {
    const previous = await db.offlineReadGrants.get(grant.key);
    if (previous?.protection && !vault) {
      throw offlineError("OFFLINE_VAULT_PROTECTION_REQUIRED");
    }
    await db.offlineReadSnapshots.bulkPut(rows);
    await db.offlineReadGrants.put(grant);
  });
}
