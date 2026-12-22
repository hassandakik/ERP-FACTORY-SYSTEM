import { writeColdStartTicket } from "./saveVerifiedOfflineReadBatchHelpers";
// Extracted from ./offlineReadCache.ts to keep that module under the source-size cap.
import {
    deriveOfflineVaultKey,
    OFFLINE_VAULT_SCHEME,
    openOfflineVaultBody,
    vaultCheckScope,
} from "./secureSnapshotVault";
import {
    COLD_START_WINDOW_MS,
    MAX_OFFLINE_READ_AGE,
    VAULT_CHECK_VALUE,
    findColdStartTicket,
    getOfflineReadGrant,
    type OfflineReadActor,
    type ReadBatchInput,
} from "./offlineReadCacheFindColdStartTicket";
import { isUnlockableVaultGrant } from "./offlineReadScopeChecks";
import { buildOfflineReadRows, openColdStartTicket, sealOfflineReadRows } from "./saveVerifiedOfflineReadBatchHelpers";

export async function openVerifiedVault(scope: OfflineReadActor, passphrase: string) {
  const grant = await getOfflineReadGrant(scope);
  if (!isUnlockableVaultGrant(grant)) return null;
  const vault = await deriveOfflineVaultKey(passphrase, grant.vaultSalt);
  const check = await openOfflineVaultBody(
    grant.vaultCheck,
    vault,
    vaultCheckScope(scope, grant.preparedAt, grant.expiresAt)
  );
  return check === VAULT_CHECK_VALUE ? vault : null;
}
export async function prepareSealedBatch(input: ReadBatchInput, now: number, passphrase?: string) {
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
  return { rows, sealed, lifetime };
}
export async function readColdTicket(passphrase: string) {
  const ticket = await findColdStartTicket();
  if (!ticket) return null;
  const opened = await openColdStartTicket(passphrase, ticket);
  if (!opened) return null;
  const { vault, identity } = opened;
  const grant = await getOfflineReadGrant(ticket);
  if (!grant || grant.vaultSalt !== ticket.vaultSalt || grant.expiresAt <= Date.now()) return null;
  return { ticket, vault, identity, grant };
}

export async function persistColdTicket(...parts: Parameters<typeof writeColdStartTicket>) {
  const [scope, vault, identity] = parts;
  try {
    const grant = await getOfflineReadGrant(scope);
    if (!grant || grant.protection !== OFFLINE_VAULT_SCHEME || grant.vaultSalt !== vault.vault.salt) return;
    await writeColdStartTicket(scope, vault, identity);
  } catch {
    // A ticket is a convenience for a later outage; never fail the unlock over it.
  }
}
