import { STARTUP_API } from "@/lib/api/startupEndpoints";
// Extracted from ./offlineReadCache.ts to keep that module under the source-size cap.
import { offlineError } from "./offlineError";
import { type OfflineVaultKey } from "./secureSnapshotVault";
import { setColdStartReadOnlyUntil } from "./coldStartState";
import {
  MAX_OFFLINE_READ_AGE,
  type ColdStartIdentity,
  type OfflineReadActor,
  type ReadBatchInput,
} from "./offlineReadCacheFindColdStartTicket";
import { coldStartTicketParticipantsAgree, isSameOfflineReadActor } from "./offlineReadScopeChecks";
import {
  buildOfflineReadGrant,
  deleteColdStartAccess,
  parseVerifiedIdentityResponses,
  storeOfflineReadBatch,
  type VerifiedIdentityFacts,
} from "./saveVerifiedOfflineReadBatchHelpers";
import { fetchIdentityResponses, fetchRefreshIdentity, hasSameIdentity } from "./offlineIdentityChecks";
import { persistColdTicket, prepareSealedBatch, readColdTicket, openVerifiedVault } from "./offlineVaultAccess";
export let verifiedScope: (OfflineReadActor & { expiresAt: number; verifiedAt: number; coldStart: boolean }) | null =
  null;

/** The identity responses of the last live verification (memory only; sealed into the ticket). */
let lastVerifiedIdentity: (OfflineReadActor & { identity: ColdStartIdentity }) | null = null;

/** A saved ticket or cached query result never provides write authority. */
export function verifiedTransactionIdentity(actor: OfflineReadActor): ColdStartIdentity | null {
  if (
    !lastVerifiedIdentity ||
    !isSameOfflineReadActor(lastVerifiedIdentity, actor) ||
    !isSameOfflineReadActor(getVerifiedOfflineReadScope(), actor) ||
    verifiedScope?.coldStart !== false
  ) {
    return null;
  }
  return lastVerifiedIdentity.identity;
}

export let coldStartIdentity: ColdStartIdentity | null = null;

export let verificationVersion = 0;

export let unlockedVault: (OfflineReadActor & { vault: OfflineVaultKey }) | null = null;

export function lockVerifiedOfflineReadVault(): void {
  const wasUnlocked = unlockedVault !== null;
  unlockedVault = null;
  if (wasUnlocked && typeof window !== "undefined") window.dispatchEvent(new Event("erp:offline-vault-state-changed"));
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
    const vault = await openVerifiedVault(scope, passphrase);
    const verified = getVerifiedOfflineReadScope();
    if (!vault || verificationVersion !== currentVersion || !isSameOfflineReadActor(verified, scope)) return false;
    unlockedVault = { ...scope, vault };
    await issueColdStartTicket();
    if (typeof window !== "undefined") window.dispatchEvent(new Event("erp:offline-vault-state-changed"));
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
  lastVerifiedIdentity = null;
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
  lastVerifiedIdentity = null;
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

/**
 * Plan batch 5: the server answered and this account is disabled or no
 * longer belongs to the company, so its cold-start key on this laptop goes.
 */
async function wipeRevokedColdStartAccess(
  { userId, userActive, assigned, offlineReadRestricted }: VerifiedIdentityFacts,
  companyId: number
): Promise<boolean> {
  if (userId && (!userActive || !assigned || offlineReadRestricted)) {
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
    const facts = parseVerifiedIdentityResponses(user, selected, assignments, companyId);
    if (requestVersion !== verificationVersion) return null;
    if (await wipeRevokedColdStartAccess(facts, companyId)) return null;
    if (
      requestVersion !== verificationVersion ||
      !facts.userId ||
      !facts.userActive ||
      !facts.assigned ||
      facts.selectedId !== companyId
    )
      return null;

    const actor = { companyId, userId: facts.userId };
    activateVerifiedOfflineReadScope(actor);
    lastVerifiedIdentity = {
      ...actor,
      identity: {
        [STARTUP_API.identity.me]: user,
        [STARTUP_API.identity.sessionCompany]: selected,
        [STARTUP_API.identity.userCompanies]: assignments,
      },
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
  const { rows, sealed, lifetime } = await prepareSealedBatch(input, now, passphrase);
  const { vault } = sealed;
  const stillVerified = getVerifiedOfflineReadScope();
  if (verificationVersion !== currentVersion || !isSameOfflineReadActor(stillVerified, input)) {
    throw offlineError("OFFLINE_READ_SCOPE_MISMATCH");
  }
  const grant = buildOfflineReadGrant(input, rows, sealed, now, lifetime);
  await storeOfflineReadBatch(rows, grant, vault);
  lockVerifiedOfflineReadVault();
  const verifiedAfterSave = getVerifiedOfflineReadScope();
  if (vault && isSameOfflineReadActor(verifiedAfterSave, input) && currentVersion === verificationVersion) {
    unlockedVault = { companyId: input.companyId, userId: input.userId, vault };
    await issueColdStartTicket();
    if (typeof window !== "undefined") window.dispatchEvent(new Event("erp:offline-vault-state-changed"));
  }
}

/** Seal (or refresh) this account's ticket; only while verified online with the vault unlocked. */
export async function issueColdStartTicket(): Promise<void> {
  const scope = verifiedScope;
  const vault = unlockedVault;
  const identity = lastVerifiedIdentity;
  if (!scope || !vault || !identity || !coldStartTicketParticipantsAgree(scope, vault, identity)) return;
  return persistColdTicket(scope, vault, identity);
}

/**
 * Open the newest ticket with the cache passphrase: read-only access to that
 * account's cached data until the ticket (and the cache) expire. Never an
 * authenticated session and never a write.
 */
export async function unlockColdStartReadOnly(passphrase: string): Promise<boolean> {
  try {
    const opened = await readColdTicket(passphrase);
    if (!opened) return false;
    const { ticket, grant, identity, vault } = opened;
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
  await deleteColdStartAccess(userId, companyId);
  if (verifiedScope?.userId === userId) revokeOfflineReadScope();
}

/** A Phase 3 refresh must obtain live authorization without losing the already
 * unlocked key on a transient network failure. It never restores a logged-out
 * session or renews a cold-start ticket from a cached identity response. */
export async function reverifyUnlockedOfflineScope(
  actor: OfflineReadActor,
  transport: typeof fetch,
  signal: AbortSignal
): Promise<boolean> {
  const scope = verifiedScope;
  const vault = unlockedVault;
  const version = verificationVersion;
  if (
    !scope ||
    scope.coldStart ||
    !vault ||
    !isSameOfflineReadActor(scope, actor) ||
    !isSameOfflineReadActor(vault, actor) ||
    scope.expiresAt <= Date.now() ||
    signal.aborted
  )
    return false;
  const same = () =>
    verificationVersion === version &&
    verifiedScope === scope &&
    unlockedVault === vault &&
    !signal.aborted &&
    scope.expiresAt > Date.now();
  const invalidate = async () => {
    if (!same()) return;
    revokeOfflineReadScope();
    await wipeColdStartAccess(actor.userId, actor.companyId);
  };
  try {
    const refreshed = await fetchRefreshIdentity(actor, transport, signal, same, invalidate);
    if (!refreshed || !same()) return false;
    const { user, selected, assignments } = refreshed;
    // Compare server identity and the actor's company assignment. If the role,
    // location, station or other access-bearing identity changed, require fresh
    // preparation rather than retaining responses downloaded under the old role.
    const previous = lastVerifiedIdentity?.identity;
    const identity = {
      [STARTUP_API.identity.me]: user,
      [STARTUP_API.identity.sessionCompany]: selected,
      [STARTUP_API.identity.userCompanies]: assignments,
    };
    if (!hasSameIdentity(previous, user, assignments, actor)) {
      await invalidate();
      return false;
    }
    const now = Date.now();
    // Keep object identity stable during a refresh; the actor and vault have not changed.
    scope.verifiedAt = now;
    scope.expiresAt = now + MAX_OFFLINE_READ_AGE;
    lastVerifiedIdentity = { ...actor, identity };
    return true;
  } catch {
    return false;
  }
}
