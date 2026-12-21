// Extracted from ./saveVerifiedOfflineReadBatch.ts
import { offlineError } from "./offlineError";
import {
  deriveOfflineVaultKey,
  OFFLINE_VAULT_SCHEME,
  type OfflineVaultKey,
  openOfflineVaultBody,
  sealOfflineVaultBody,
  vaultCheckScope,
} from "./secureSnapshotVault";
import { buildOfflinePreparationLedger, preparationLedgerScope } from "./offlinePreparationLedger";
import { db, type OfflineColdStartTicket, type OfflineReadGrant, type OfflineReadSnapshot } from "../db";
import { normalizeOfflineReadUrl, offlineReadinessKey, offlineReadKey } from "./offlineReadPolicy";
import {
  COLD_START_IDENTITY_URLS,
  COLD_START_TICKET_MARKER,
  COLD_START_WINDOW_MS,
  VAULT_CHECK_VALUE,
  coldStartTicketScope,
  type ColdStartIdentity,
  type OfflineReadActor,
  type findColdStartTicket,
  type ReadBatchInput,
} from "./offlineReadCacheFindColdStartTicket";
import { API } from "@/lib/api/endpoints";

function readIdentityUserId(user: unknown): string {
  return user && typeof user === "object" && "id" in user ? String(user.id ?? "") : "";
}

function readIdentityUserActive(user: unknown): boolean {
  return user && typeof user === "object" && "active" in user ? user.active !== false : true;
}

function readSelectedCompanyId(selected: unknown): number {
  return selected && typeof selected === "object" && "companyId" in selected ? Number(selected.companyId) : 0;
}

function isActivelyAssignedToCompany(assignments: unknown, companyId: number): boolean {
  return (
    Array.isArray(assignments) &&
    assignments.some(
      (item) => item && typeof item === "object" && Number(item.companyId) === companyId && item.companyActive !== false
    )
  );
}

function readOfflineRestriction(selected: unknown): boolean {
  return Boolean(
    selected &&
    typeof selected === "object" &&
    "offlineReadRestricted" in selected &&
    selected.offlineReadRestricted !== false
  );
}

/** The live identity responses, read without trusting their shape. */
export function parseVerifiedIdentityResponses(
  user: unknown,
  selected: unknown,
  assignments: unknown,
  companyId: number
) {
  return {
    userId: readIdentityUserId(user),
    selectedId: readSelectedCompanyId(selected),
    userActive: readIdentityUserActive(user),
    assigned: isActivelyAssignedToCompany(assignments, companyId),
    offlineReadRestricted: readSelectedCompanyId(selected) === companyId && readOfflineRestriction(selected),
  };
}

export type VerifiedIdentityFacts = ReturnType<typeof parseVerifiedIdentityResponses>;

export function identityPermitsOfflineRead(facts: VerifiedIdentityFacts, actor: OfflineReadActor): boolean {
  return (
    facts.userActive &&
    facts.assigned &&
    !facts.offlineReadRestricted &&
    facts.userId === actor.userId &&
    facts.selectedId === actor.companyId
  );
}

/** One snapshot row per downloaded URL; throws on an incomplete dataset or a duplicate, unnormalized or non-JSON entry. */
export function buildOfflineReadRows(input: ReadBatchInput, now: number, lifetime: number): OfflineReadSnapshot[] {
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

export interface SealedReadBatch {
  vault: OfflineVaultKey | null;
  vaultCheck: string | undefined;
  preparationLedger: string | undefined;
}

/**
 * Perform all expensive PBKDF2 and AES-GCM work BEFORE the IndexedDB
 * transaction; Dexie transactions must not wait on unrelated async crypto.
 */
export async function sealOfflineReadRows(
  rows: OfflineReadSnapshot[],
  passphrase: string | undefined,
  input: ReadBatchInput,
  now: number,
  lifetime: number,
  reusableVaultSalt?: string
): Promise<SealedReadBatch> {
  let vault: OfflineVaultKey | null = null;
  let vaultCheck: string | undefined;
  let preparationLedger: string | undefined;
  if (passphrase !== undefined) {
    vault = await deriveOfflineVaultKey(passphrase, reusableVaultSalt);
    for (const row of rows) {
      row.body = await sealOfflineVaultBody(row.body, vault, row);
    }
    vaultCheck = await sealOfflineVaultBody(VAULT_CHECK_VALUE, vault, vaultCheckScope(input, now, now + lifetime));
    if (input.preparationScopes?.length) {
      const ledger = buildOfflinePreparationLedger(input, input.preparationScopes, now, now + lifetime);
      preparationLedger = await sealOfflineVaultBody(
        JSON.stringify(ledger),
        vault,
        preparationLedgerScope(input, now, now + lifetime)
      );
    }
  }
  return { vault, vaultCheck, preparationLedger };
}

export function buildOfflineReadGrant(
  input: ReadBatchInput,
  rows: OfflineReadSnapshot[],
  { vault, vaultCheck, preparationLedger }: SealedReadBatch,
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
    completed: rows.length,
    total: input.total,
    errors: "[]",
    packSummary: JSON.stringify(input.packSummary ?? {}),
    protection: vault ? OFFLINE_VAULT_SCHEME : undefined,
    vaultSalt: vault?.salt,
    vaultCheck,
    preparationLedger,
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

/** Seal and store the ticket for an account whose grant matches the unlocked vault. */
export async function writeColdStartTicket(
  scope: OfflineReadActor & { verifiedAt: number },
  vault: OfflineReadActor & { vault: OfflineVaultKey },
  identity: { identity: ColdStartIdentity }
): Promise<void> {
  const ticket = {
    key: offlineReadinessKey(scope.companyId, scope.userId),
    userId: scope.userId,
    companyId: scope.companyId,
    verifiedAt: scope.verifiedAt,
    expiresAt: scope.verifiedAt + COLD_START_WINDOW_MS,
    vaultSalt: vault.vault.salt,
  };
  const sealed = await sealOfflineVaultBody(
    JSON.stringify({ marker: COLD_START_TICKET_MARKER, identity: identity.identity }),
    vault.vault,
    coldStartTicketScope(ticket)
  );
  await db.offlineColdStartTickets.put({ ...ticket, sealed });
}

/** The identity sealed in an opened ticket, or null when the ticket body is not this account's. */
function readColdStartTicketIdentity(
  opened: unknown,
  ticket: Pick<OfflineColdStartTicket, "userId">
): Partial<ColdStartIdentity> | null {
  const body = opened as { marker?: unknown; identity?: Partial<ColdStartIdentity> };
  const identity = body?.identity;
  const me = identity?.[API.auth.me.path] as { id?: unknown } | undefined;
  if (
    body?.marker !== COLD_START_TICKET_MARKER ||
    !identity ||
    COLD_START_IDENTITY_URLS.some((url) => !(url in identity)) ||
    String(me?.id ?? "") !== ticket.userId
  )
    return null;
  return identity;
}

/** Open a ticket with the passphrase; null when it does not hold this account's sealed identity. */
export async function openColdStartTicket(
  passphrase: string,
  ticket: NonNullable<Awaited<ReturnType<typeof findColdStartTicket>>>
): Promise<{ vault: OfflineVaultKey; identity: Partial<ColdStartIdentity> } | null> {
  const vault = await deriveOfflineVaultKey(passphrase, ticket.vaultSalt);
  const opened: unknown = JSON.parse(await openOfflineVaultBody(ticket.sealed, vault, coldStartTicketScope(ticket)));
  const identity = readColdStartTicketIdentity(opened, ticket);
  if (!identity) return null;
  return { vault, identity };
}

/** Delete the cold-start tickets (and, for one company, its grant and cached data). */
export async function deleteColdStartAccess(userId: string, companyId?: number): Promise<void> {
  try {
    const tickets = await db.offlineColdStartTickets.toArray();
    const doomed = tickets.filter((t) => t.userId === userId && (companyId === undefined || t.companyId === companyId));
    await db.offlineColdStartTickets.bulkDelete(doomed.map((t) => t.key));
    // Phase 2 page snapshots are always encrypted and must also be removed
    // on explicit logout across all companies, not only when a company is revoked.
    if (companyId === undefined) {
      await db.offlineReadSnapshots.filter((row) => row.userId === userId && row.key.startsWith("page:v1:")).delete();
    }
    if (companyId !== undefined) {
      await db.offlineReadGrants.delete(offlineReadinessKey(companyId, userId));
      await db.offlineReadSnapshots.where("[companyId+userId]").equals([companyId, userId]).delete();
    }
  } catch {
    // Best effort: an unavailable IndexedDB holds no usable ticket either.
  }
}
