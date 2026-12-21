// Extracted from ./offlineReadCache.ts to keep that module under the source-size cap.
import { offlineError } from "./offlineError";
import {
  deriveOfflineVaultKey,
  OFFLINE_VAULT_SCHEME,
  type OfflineVaultKey,
  openOfflineVaultBody,
  vaultCheckScope,
} from "./secureSnapshotVault";
import { setColdStartReadOnlyUntil } from "./coldStartState";
import {
  COLD_START_WINDOW_MS,
  MAX_OFFLINE_READ_AGE,
  VAULT_CHECK_VALUE,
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
} from "./offlineReadScopeChecks";
import {
  buildOfflineReadGrant,
  buildOfflineReadRows,
  deleteColdStartAccess,
  openColdStartTicket,
  identityPermitsOfflineRead,
  parseVerifiedIdentityResponses,
  sealOfflineReadRows,
  storeOfflineReadBatch,
  writeColdStartTicket,
  type VerifiedIdentityFacts,
} from "./saveVerifiedOfflineReadBatchHelpers";
import { API } from "@/lib/api/endpoints";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";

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

/** The live identity responses a verification reads, or null when any request failed. */
async function fetchIdentityResponses(): Promise<{ user: unknown; selected: unknown; assignments: unknown } | null> {
  const [userRes, companyRes, assignmentsRes] = await Promise.all([
    fetch(API.auth.me.path, { credentials: "include", cache: "no-store" }),
    fetch(OFFLINE_API.identity.sessionCompany, { credentials: "include", cache: "no-store" }),
    fetch(OFFLINE_API.identity.userCompanies, { credentials: "include", cache: "no-store" }),
  ]);
  if (
    [userRes, companyRes, assignmentsRes].some(
      (res) => !res.ok || res.redirected || res.headers.has("X-ERP-Offline-Snapshot")
    )
  )
    return null;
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
        [OFFLINE_API.identity.me]: user,
        [OFFLINE_API.identity.sessionCompany]: selected,
        [OFFLINE_API.identity.userCompanies]: assignments,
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
  // An encrypted cache may serve a read-only cold start for 24 hours (decision 10).
  const lifetime = passphrase !== undefined ? COLD_START_WINDOW_MS : MAX_OFFLINE_READ_AGE;
  const rows = buildOfflineReadRows(input, now, lifetime);
  let reusableVaultSalt: string | undefined;
  if (passphrase !== undefined) {
    const previous = await getOfflineReadGrant(input);
    if (
      previous?.status === "ready" &&
      previous.protection === OFFLINE_VAULT_SCHEME &&
      typeof previous.vaultSalt === "string" &&
      typeof previous.vaultCheck === "string" &&
      previous.expiresAt > now
    ) {
      try {
        const candidate = await deriveOfflineVaultKey(passphrase, previous.vaultSalt);
        const check = await openOfflineVaultBody(
          previous.vaultCheck,
          candidate,
          vaultCheckScope(input, previous.preparedAt, previous.expiresAt)
        );
        if (check === VAULT_CHECK_VALUE) reusableVaultSalt = previous.vaultSalt;
      } catch {
        // A changed passphrase starts a new vault generation. Old page
        // snapshots stay sealed under their prior salt and cannot reappear.
      }
    }
  }
  const sealed = await sealOfflineReadRows(rows, passphrase, input, now, lifetime, reusableVaultSalt);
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
  try {
    const grant = await getOfflineReadGrant(scope);
    if (!grant || grant.protection !== OFFLINE_VAULT_SCHEME || grant.vaultSalt !== vault.vault.salt) return;
    await writeColdStartTicket(scope, vault, identity);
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
    const opened = await openColdStartTicket(passphrase, ticket);
    if (!opened) return false;
    const { vault, identity } = opened;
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
  await deleteColdStartAccess(userId, companyId);
  if (verifiedScope?.userId === userId) revokeOfflineReadScope();
}

function unusableIdentityResponse(responses: readonly Response[]) {
  return responses.some(
    (response) => !response.ok || response.redirected || response.headers.has("X-ERP-Offline-Snapshot")
  );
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
    const responses = await Promise.all(
      COLD_IDENTITY_PATHS.map((url) =>
        transport(url, { method: "GET", credentials: "include", cache: "no-store", redirect: "error", signal })
      )
    );
    if (!same()) return false;
    if (responses.some((response) => response.status === 401 || response.status === 403)) {
      await invalidate();
      return false;
    }
    if (unusableIdentityResponse(responses)) return false;
    const [user, selected, assignments]: unknown[] = await Promise.all(responses.map((response) => response.json()));
    if (!same()) return false;
    const facts = parseVerifiedIdentityResponses(user, selected, assignments, actor.companyId);
    if (!identityPermitsOfflineRead(facts, actor)) {
      await invalidate();
      return false;
    }
    // Compare server identity and the actor's company assignment. If the role,
    // location, station or other access-bearing identity changed, require fresh
    // preparation rather than retaining responses downloaded under the old role.
    const previous = lastVerifiedIdentity?.identity;
    const identity = {
      [OFFLINE_API.identity.me]: user,
      [OFFLINE_API.identity.sessionCompany]: selected,
      [OFFLINE_API.identity.userCompanies]: assignments,
    };
    if (
      !previous ||
      identityFingerprint(
        previous[OFFLINE_API.identity.me],
        previous[OFFLINE_API.identity.userCompanies],
        actor.companyId
      ) !== identityFingerprint(user, assignments, actor.companyId)
    ) {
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

const COLD_IDENTITY_PATHS = [
  API.auth.me.path,
  OFFLINE_API.identity.sessionCompany,
  OFFLINE_API.identity.userCompanies,
] as const;
function identityFingerprint(user: unknown, assignments: unknown, companyId: number): string {
  const u = user && typeof user === "object" ? (user as Record<string, unknown>) : {};
  const fields = [
    "id",
    "active",
    "role",
    "currentRole",
    "currentCompanyId",
    "assignedLocationId",
    "currentLocationId",
    "cashAccountId",
    "posStation",
    "currentPOSStation",
    "posViewOnly",
    "canSellNegativeStock",
    "canAccessCustomers",
    "canDeleteRecords",
    "daybookEditDays",
  ];
  const assignment = Array.isArray(assignments)
    ? assignments.find(
        (row) => row && typeof row === "object" && Number((row as Record<string, unknown>).companyId) === companyId
      )
    : null;
  const a = assignment && typeof assignment === "object" ? (assignment as Record<string, unknown>) : {};
  // Developer assignments synthesize createdAt on every GET. Compare only
  // authorization-bearing fields, not incidental timestamps or names.
  const membershipFields = [
    "id",
    "userId",
    "companyId",
    "companyActive",
    "companyType",
    "role",
    "assignedLocationId",
    "cashAccountId",
    "posStation",
    "canSellNegativeStock",
    "daybookEditDays",
    "canAccessCustomers",
    "canDeleteRecords",
    "posViewOnly",
  ];
  const membership = membershipFields.map((key) => a[key]);
  return JSON.stringify([fields.map((key) => u[key]), membership]);
}
