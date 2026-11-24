// Extracted from ./saveVerifiedOfflineReadBatch.ts: the pure scope checks behind unlock and the cold-start ticket.
import { OFFLINE_VAULT_SCHEME } from "./secureSnapshotVault";
import type { OfflineReadGrant } from "../db";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";

/** True when `actual` is the same user in the same company as `expected`. */
export function isSameOfflineReadActor(
  actual: OfflineReadActor | null | undefined,
  expected: OfflineReadActor
): boolean {
  return actual?.userId === expected.userId && actual?.companyId === expected.companyId;
}

/** A grant a passphrase may unlock: ready, unexpired and sealed with the vault scheme. */
export function isUnlockableVaultGrant(
  grant: OfflineReadGrant | null
): grant is OfflineReadGrant & { vaultSalt: string; vaultCheck: string } {
  return Boolean(
    grant &&
    grant.status === "ready" &&
    grant.expiresAt > Date.now() &&
    grant.protection === OFFLINE_VAULT_SCHEME &&
    grant.vaultSalt &&
    grant.vaultCheck
  );
}

/** A ticket may be sealed only when the live scope, unlocked vault and verified identity agree. */
export function coldStartTicketParticipantsAgree(
  scope: OfflineReadActor & { coldStart: boolean },
  vault: OfflineReadActor,
  identity: OfflineReadActor
): boolean {
  return !scope.coldStart && isSameOfflineReadActor(vault, scope) && isSameOfflineReadActor(identity, scope);
}
