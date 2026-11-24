// Extracted from ./saveVerifiedOfflineReadBatch.ts: the pure checks behind verification, unlock and cold start.
import { OFFLINE_VAULT_SCHEME } from "./secureSnapshotVault";
import type { OfflineColdStartTicket, OfflineReadGrant } from "../db";
import {
  COLD_START_IDENTITY_URLS,
  COLD_START_TICKET_MARKER,
  type ColdStartIdentity,
  type OfflineReadActor,
} from "./offlineReadCacheFindColdStartTicket";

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

export interface VerifiedIdentityFacts {
  userId: string;
  selectedId: number;
  userActive: boolean;
  assigned: boolean;
}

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

/** Read the user, selected company and assignment facts out of the identity responses. */
export function readVerifiedIdentityFacts(
  user: unknown,
  selected: unknown,
  assignments: unknown,
  companyId: number
): VerifiedIdentityFacts {
  return {
    userId: readIdentityUserId(user),
    selectedId: readSelectedCompanyId(selected),
    userActive: readIdentityUserActive(user),
    assigned: isActivelyAssignedToCompany(assignments, companyId),
  };
}

/** A ticket may be sealed only when the live scope, unlocked vault and verified identity agree. */
export function coldStartTicketParticipantsAgree(
  scope: OfflineReadActor & { coldStart: boolean },
  vault: OfflineReadActor,
  identity: OfflineReadActor
): boolean {
  return !scope.coldStart && isSameOfflineReadActor(vault, scope) && isSameOfflineReadActor(identity, scope);
}

/** The identity sealed in an opened ticket, or null when the ticket body is not this account's. */
export function readColdStartTicketIdentity(
  opened: unknown,
  ticket: Pick<OfflineColdStartTicket, "userId">
): Partial<ColdStartIdentity> | null {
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
  return identity;
}
