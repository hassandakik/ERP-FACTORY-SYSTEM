// Extracted from ./offlineReadCache.ts to keep that module under the source-size cap.
import { offlineError } from "./offlineError";
import {
  deriveOfflineVaultKey,
  OFFLINE_VAULT_SCHEME,
  type OfflineVaultKey,
  openOfflineVaultBody,
  sealOfflineVaultBody,
  vaultCheckScope,
} from "./secureSnapshotVault";
import { setColdStartReadOnlyUntil } from "./coldStartState";
import { db } from "../db";
import { offlineReadinessKey } from "./offlineReadPolicy";
import {
  COLD_START_TICKET_MARKER,
  COLD_START_WINDOW_MS,
  MAX_OFFLINE_READ_AGE,
  VAULT_CHECK_VALUE,
  coldStartTicketScope,
  findColdStartTicket,
  getOfflineReadGrant,
  type ColdStartIdentity,
  type OfflineReadActor,
  type ReadBatchInput,
} from "./offlineReadCacheFindColdStartTicket";
import {
  coldStartTicketParticipantsAgree,
  isSameOfflineReadActor,
  isUnlockableVaultGrant,
  readColdStartTicketIdentity,
  readVerifiedIdentityFacts,
  type VerifiedIdentityFacts,
} from "./offlineReadScopeChecks";
import {
  buildOfflineReadSnapshotRows,
  buildReadyOfflineReadGrant,
  sealOfflineReadSnapshotRows,
  storeOfflineReadBatch,
} from "./offlineReadBatchRecords";

export let verifiedScope: (OfflineReadActor & { expiresAt: number; verifiedAt: number; coldStart: boolean }) | null =
  null;

/** The identity responses of the last live verification (memory only; sealed into the ticket). */
let lastVerifiedIdentity: (OfflineReadActor & { identity: ColdStartIdentity }) | null = null;

export let coldStartIdentity: ColdStartIdentity | null = null;

export let verificationVersion = 0;

export let unlockedVault: (OfflineReadActor & { vault: OfflineVaultKey }) | null = null;

export function lockVerifiedOfflineReadVault(): void {
  unlockedVault = null;
}

/**
 * An unlock never creates authentication: it needs the live, verified scope
 * established by Phase 2. Lost passphrases require a fresh online preparation.
 */
export async function unlockVerifiedOfflineReadVault(passphrase: string): Promise<boolean> {
  lockVerifiedOfflineReadVault();
  const scope = getVerifiedOfflineReadScope();
  if (!scope) return false;
  const currentVersion = verificationVersion;
  try {
    const grant = await getOfflineReadGrant(scope);
    if (!isUnlockableVaultGrant(grant)) return false;
    const vault = await deriveOfflineVaultKey(passphrase, grant.vaultSalt);
    const check = await openOfflineVaultBody(
      grant.vaultCheck,
      vault,
      vaultCheckScope(scope, grant.preparedAt, grant.expiresAt)
    );
    const verified = getVerifiedOfflineReadScope();
    if (
      check !== VAULT_CHECK_VALUE ||
      verificationVersion !== currentVersion ||
      !isSameOfflineReadActor(verified, scope)
    )
      return false;
    unlockedVault = { ...scope, vault };
    await issueColdStartTicket();
    return true;
  } catch {
    return false;
  }
}

/** In-memory scope only. Never restore authenticated status from IndexedDB. */
export function activateVerifiedOfflineReadScope(actor: OfflineReadActor, ttlMs = MAX_OFFLINE_READ_AGE): void {
  if (!Number.isSafeInteger(actor.companyId) || actor.companyId <= 0 || !actor.userId.trim()) {
    throw offlineError("OFFLINE_READ_ACTOR_INVALID");
  }
  // A fresh verification invalidates in-flight reads and unlocks.
  verificationVersion++;
  lockVerifiedOfflineReadVault();
  const now = Date.now();
  verifiedScope = {
    companyId: actor.companyId,
    userId: actor.userId,
    expiresAt: now + Math.min(Math.max(0, ttlMs), MAX_OFFLINE_READ_AGE),
    verifiedAt: now,
    coldStart: false,
  };
  coldStartIdentity = null;
  setColdStartReadOnlyUntil(null);
}

export function revokeOfflineReadScope(): void {
  verificationVersion++;
  verifiedScope = null;
  coldStartIdentity = null;
  setColdStartReadOnlyUntil(null);
  lockVerifiedOfflineReadVault();
  if (typeof window !== "undefined") window.dispatchEvent(new Event("erp:offline-cold-start-changed"));
}

export function getVerifiedOfflineReadScope(): OfflineReadActor | null {
  if (!verifiedScope || verifiedScope.expiresAt <= Date.now()) {
    verifiedScope = null;
    lockVerifiedOfflineReadVault();
    return null;
  }
  return { companyId: verifiedScope.companyId, userId: verifiedScope.userId };
}

/** The live identity responses a verification reads, or null when any request failed. */
async function fetchIdentityResponses(): Promise<{ user: unknown; selected: unknown; assignments: unknown } | null> {
  const [userRes, companyRes, assignmentsRes] = await Promise.all([
    fetch("/api/auth/me", { credentials: "include", cache: "no-store" }),
    fetch("/api/auth/session-company", { credentials: "include", cache: "no-store" }),
    fetch("/api/user/companies", { credentials: "include", cache: "no-store" }),
  ]);
  if (!userRes.ok || !companyRes.ok || !assignmentsRes.ok) return null;
  const user: unknown = await userRes.json();
  const selected: unknown = await companyRes.json();
  const assignments: unknown = await assignmentsRes.json();
  return { user, selected, assignments };
}

/**
 * Plan batch 5: the server answered and this account is disabled or no
 * longer belongs to the company, so its cold-start key on this laptop goes.
 */
async function wipeRevokedColdStartAccess(
  { userId, userActive, assigned }: VerifiedIdentityFacts,
  companyId: number
): Promise<boolean> {
  if (userId && (!userActive || !assigned)) {
    await wipeColdStartAccess(userId, !userActive ? undefined : companyId);
    return true;
  }
  return false;
}

export async function verifyOfflineReadScope(companyId: number): Promise<OfflineReadActor | null> {
  revokeOfflineReadScope();
  const requestVersion = verificationVersion;
  if (!Number.isSafeInteger(companyId) || companyId <= 0) return null;
  try {
    const responses = await fetchIdentityResponses();
    if (!responses) return null;
    const { user, selected, assignments } = responses;
    const facts = readVerifiedIdentityFacts(user, selected, assignments, companyId);
    if (requestVersion !== verificationVersion) return null;
    if (await wipeRevokedColdStartAccess(facts, companyId)) return null;
    if (!facts.userId || facts.selectedId !== companyId) return null;

    const actor = { companyId, userId: facts.userId };
    activateVerifiedOfflineReadScope(actor);
    lastVerifiedIdentity = {
      ...actor,
      identity: { "/api/auth/me": user, "/api/auth/session-company": selected, "/api/user/companies": assignments },
    };
    if (typeof window !== "undefined") window.dispatchEvent(new Event("erp:offline-read-scope-verified"));
    return actor;
  } catch {
    // Never trust a previous verified scope after a failed verification attempt
    // that explicitly sought to change/reconfirm the user and company.
    return null;
  }
}

/** Atomically promote a complete set of downloaded JSON snapshots. */
export async function saveVerifiedOfflineReadBatch(input: ReadBatchInput, passphrase?: string): Promise<void> {
  const scope = getVerifiedOfflineReadScope();
  if (!isSameOfflineReadActor(scope, input) || isColdStartReadOnly()) {
    throw offlineError("OFFLINE_READ_SCOPE_MISMATCH");
  }
  const currentVersion = verificationVersion;
  const now = Date.now();
  // An encrypted cache may serve a read-only cold start for 24 hours (decision 10).
  const lifetime = passphrase !== undefined ? COLD_START_WINDOW_MS : MAX_OFFLINE_READ_AGE;
  const rows = buildOfflineReadSnapshotRows(input, now, lifetime);
  const sealed = await sealOfflineReadSnapshotRows(rows, passphrase, input, now, lifetime);
  const { vault } = sealed;
  const stillVerified = getVerifiedOfflineReadScope();
  if (verificationVersion !== currentVersion || !isSameOfflineReadActor(stillVerified, input)) {
    throw offlineError("OFFLINE_READ_SCOPE_MISMATCH");
  }
  const grant = buildReadyOfflineReadGrant(input, rows.length, sealed, now, lifetime);
  await storeOfflineReadBatch(rows, grant, vault);
  lockVerifiedOfflineReadVault();
  const verifiedAfterSave = getVerifiedOfflineReadScope();
  if (vault && isSameOfflineReadActor(verifiedAfterSave, input) && currentVersion === verificationVersion) {
    unlockedVault = { companyId: input.companyId, userId: input.userId, vault };
    await issueColdStartTicket();
  }
}

/** Seal (or refresh) this account's ticket; only while verified online with the vault unlocked. */
async function issueColdStartTicket(): Promise<void> {
  const scope = verifiedScope;
  const vault = unlockedVault;
  const identity = lastVerifiedIdentity;
  if (!scope || !vault || !identity || !coldStartTicketParticipantsAgree(scope, vault, identity)) return;
  try {
    const grant = await getOfflineReadGrant(scope);
    if (!grant || grant.protection !== OFFLINE_VAULT_SCHEME || grant.vaultSalt !== vault.vault.salt) return;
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
  } catch {
    // A ticket is a convenience for a later outage; never fail the unlock over it.
  }
}

/**
 * Open the newest ticket with the cache passphrase: read-only access to that
 * account's cached data until the ticket (and the cache) expire. Never an
 * authenticated session and never a write.
 */
export async function unlockColdStartReadOnly(passphrase: string): Promise<boolean> {
  const ticket = await findColdStartTicket();
  if (!ticket) return false;
  try {
    const vault = await deriveOfflineVaultKey(passphrase, ticket.vaultSalt);
    const opened: unknown = JSON.parse(await openOfflineVaultBody(ticket.sealed, vault, coldStartTicketScope(ticket)));
    const identity = readColdStartTicketIdentity(opened, ticket);
    if (!identity) return false;
    const grant = await getOfflineReadGrant(ticket);
    if (!grant || grant.vaultSalt !== ticket.vaultSalt || grant.expiresAt <= Date.now()) return false;
    verificationVersion++;
    verifiedScope = {
      companyId: ticket.companyId,
      userId: ticket.userId,
      expiresAt: Math.min(ticket.expiresAt, grant.expiresAt),
      verifiedAt: ticket.verifiedAt,
      coldStart: true,
    };
    unlockedVault = { companyId: ticket.companyId, userId: ticket.userId, vault };
    coldStartIdentity = identity as ColdStartIdentity;
    setColdStartReadOnlyUntil(verifiedScope.expiresAt);
    if (typeof window !== "undefined") window.dispatchEvent(new Event("erp:offline-cold-start-changed"));
    return true;
  } catch {
    return false;
  }
}

/** True while this tab is a read-only cold-start viewer: every write is refused locally. */
export function isColdStartReadOnly(): boolean {
  return getVerifiedOfflineReadScope() !== null && verifiedScope?.coldStart === true;
}

/**
 * Remove the cold-start key on this laptop: on sign-out (this account's
 * tickets), or when the server says the account was disabled (all its tickets)
 * or removed from a company (that company's ticket, grant and cached data).
 */
export async function wipeColdStartAccess(userId: string, companyId?: number): Promise<void> {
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
  if (verifiedScope?.userId === userId) revokeOfflineReadScope();
}
