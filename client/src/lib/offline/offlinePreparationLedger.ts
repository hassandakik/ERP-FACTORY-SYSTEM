import { getOfflineReadGrant, type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import { unlockedVault } from "./saveVerifiedOfflineReadBatch";
import { openOfflineVaultBody } from "./secureSnapshotVault";
import { OFFLINE_PREPARATION_LEDGER_BASIS, preparationLedgerScope, type OfflinePreparationLedger } from "./preparationLedgerData";

export * from "./preparationLedgerData";

export async function readOfflinePreparationLedger(actor: OfflineReadActor): Promise<OfflinePreparationLedger | null> {
  const grant = await getOfflineReadGrant(actor);
  const vault = unlockedVault;
  if (
    !grant?.preparationLedger ||
    grant.expiresAt <= Date.now() ||
    vault?.companyId !== actor.companyId ||
    vault.userId !== actor.userId ||
    grant.vaultSalt !== vault.vault.salt
  )
    return null;
  try {
    const value: unknown = JSON.parse(
      await openOfflineVaultBody(
        grant.preparationLedger,
        vault.vault,
        preparationLedgerScope(actor, grant.preparedAt, grant.expiresAt)
      )
    );
    if (
      !value ||
      typeof value !== "object" ||
      (value as OfflinePreparationLedger).basis !== OFFLINE_PREPARATION_LEDGER_BASIS ||
      (value as OfflinePreparationLedger).companyId !== actor.companyId ||
      (value as OfflinePreparationLedger).userId !== actor.userId ||
      (value as OfflinePreparationLedger).capturedAt !== grant.preparedAt ||
      (value as OfflinePreparationLedger).expiresAt !== grant.expiresAt ||
      !Array.isArray((value as OfflinePreparationLedger).scopes)
    )
      return null;
    return value as OfflinePreparationLedger;
  } catch {
    return null;
  }
}
