import { offlineError } from "./offlineError";
import { getOfflineReadGrant, type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import { unlockedVault } from "./saveVerifiedOfflineReadBatch";
import { openOfflineVaultBody, type VaultScope } from "./secureSnapshotVault";
import type { DatasetResult } from "../offlinePrepBuildPacksHelpers";

export const OFFLINE_PREPARATION_LEDGER_BASIS = "offline-preparation-ledger-v1" as const;

export interface OfflinePreparationScopeInput {
  datasetId: string;
  label: string;
  packId: string;
  url: string;
  state: "complete" | "skipped";
  recordCount: number;
  reason?: string;
}

export interface OfflinePreparationLedger {
  basis: typeof OFFLINE_PREPARATION_LEDGER_BASIS;
  companyId: number;
  userId: string;
  capturedAt: number;
  expiresAt: number;
  scopes: Array<OfflinePreparationScopeInput & { completeness: "complete" | "not-authorized" }>;
}

export function preparationLedgerScope(actor: OfflineReadActor, capturedAt: number, expiresAt: number): VaultScope {
  return { ...actor, url: "erp-internal://offline-preparation-ledger-v1", cachedAt: capturedAt, expiresAt };
}

export function buildOfflinePreparationLedger(
  actor: OfflineReadActor,
  scopes: OfflinePreparationScopeInput[],
  capturedAt: number,
  expiresAt: number
): OfflinePreparationLedger {
  if (!scopes.length || new Set(scopes.map((scope) => scope.url)).size !== scopes.length) {
    throw offlineError("OFFLINE_PREPARATION_LEDGER_INVALID");
  }
  return {
    basis: OFFLINE_PREPARATION_LEDGER_BASIS,
    ...actor,
    capturedAt,
    expiresAt,
    scopes: scopes.map((scope) => ({
      ...scope,
      completeness: scope.state === "complete" ? "complete" : "not-authorized",
    })),
  };
}

/** A promoted generation must account for every requested dataset. Failed or
 * ambiguous results are never omitted to make a subset look complete. */
export function promotedPreparationScopes(results: DatasetResult[]): OfflinePreparationScopeInput[] {
  if (!results.length) throw offlineError("OFFLINE_PREPARATION_LEDGER_INVALID");
  return results.map((result) => {
    if ((!result.success && !result.skipped) || (result.success && result.skipped) || !result.scope) {
      throw offlineError("OFFLINE_PREPARATION_LEDGER_INCOMPLETE");
    }
    return {
      datasetId: result.datasetId,
      label: result.label,
      packId: result.packId,
      url: result.scope,
      state: result.success ? "complete" : "skipped",
      recordCount: result.count,
      reason: result.error,
    };
  });
}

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
