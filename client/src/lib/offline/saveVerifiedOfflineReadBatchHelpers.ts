// Extracted from ./saveVerifiedOfflineReadBatch.ts
import { offlineError } from "./offlineError";
import {
  deriveOfflineVaultKey,
  OFFLINE_VAULT_SCHEME,
  type OfflineVaultKey,
  openOfflineVaultBody,
  sealOfflineVaultBody,
} from "./secureSnapshotVault";
import { db, type OfflineReadGrant, type OfflineReadSnapshot } from "../db";
import { normalizeOfflineReadUrl, offlineReadinessKey, offlineReadKey } from "./offlineReadPolicy";
import {
  COLD_START_IDENTITY_URLS,
  COLD_START_TICKET_MARKER,
  COLD_START_WINDOW_MS,
  coldStartTicketScope,
  type ColdStartIdentity,
  type OfflineReadActor,
  type findColdStartTicket,
  type ReadBatchInput,
} from "./offlineReadCacheFindColdStartTicket";

/** The live identity responses, read without trusting their shape. */
export function parseVerifiedIdentityResponses(
  user: unknown,
  selected: unknown,
  assignments: unknown,
  companyId: number
) {
  const userId = user && typeof user === "object" && "id" in user ? String(user.id ?? "") : "";
  const selectedId =
    selected && typeof selected === "object" && "companyId" in selected ? Number(selected.companyId) : 0;
  const userActive = user && typeof user === "object" && "active" in user ? user.active !== false : true;
  const assigned =
    Array.isArray(assignments) &&
    assignments.some(
      (item) => item && typeof item === "object" && Number(item.companyId) === companyId && item.companyActive !== false
    );
  return { userId, selectedId, userActive, assigned };
}

/** One snapshot row per downloaded URL; throws on a duplicate, unnormalized or non-JSON entry. */
export function buildOfflineReadRows(input: ReadBatchInput, now: number, lifetime: number): OfflineReadSnapshot[] {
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

export function buildOfflineReadGrant(
  input: ReadBatchInput,
  rows: OfflineReadSnapshot[],
  now: number,
  lifetime: number,
  vault: OfflineVaultKey | null,
  vaultCheck: string | undefined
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
  };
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

/** Open a ticket with the passphrase; null when it does not hold this account's sealed identity. */
export async function openColdStartTicket(
  passphrase: string,
  ticket: NonNullable<Awaited<ReturnType<typeof findColdStartTicket>>>
): Promise<{ vault: OfflineVaultKey; identity: Partial<ColdStartIdentity> } | null> {
  const vault = await deriveOfflineVaultKey(passphrase, ticket.vaultSalt);
  const opened: unknown = JSON.parse(await openOfflineVaultBody(ticket.sealed, vault, coldStartTicketScope(ticket)));
  const body = opened as { marker?: unknown; identity?: Partial<ColdStartIdentity> };
  const identity = body?.identity;
  const me = identity?.["/api/auth/me"] as { id?: unknown } | undefined;
  if (
    body?.marker !== COLD_START_TICKET_MARKER ||
    !identity ||
    COLD_START_IDENTITY_URLS.some((url) => !(url in identity)) ||
    String(me?.id ?? "") !== ticket.userId
  )
    return null;
  return { vault, identity };
}

/** Delete the cold-start tickets (and, for one company, its grant and cached data). */
export async function deleteColdStartAccess(userId: string, companyId?: number): Promise<void> {
  try {
    const tickets = await db.offlineColdStartTickets.toArray();
    const doomed = tickets.filter((t) => t.userId === userId && (companyId === undefined || t.companyId === companyId));
    await db.offlineColdStartTickets.bulkDelete(doomed.map((t) => t.key));
    if (companyId !== undefined) {
      await db.offlineReadGrants.delete(offlineReadinessKey(companyId, userId));
      await db.offlineReadSnapshots.where("[companyId+userId]").equals([companyId, userId]).delete();
    }
  } catch {
    // Best effort: an unavailable IndexedDB holds no usable ticket either.
  }
}
