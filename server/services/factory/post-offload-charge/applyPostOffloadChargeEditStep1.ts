// Extracted from ./applyEdit.ts
import { and, eq, isNull } from "drizzle-orm";
import { factoryOffloadAdditionalCharges } from "../../../../shared/schema";
import { computeCorrectContainerCost } from "../raw-stock-recalc";
import { resolveLegacyPostOffloadAccountingLinks } from "./legacy-links";
import { loadActiveCharges } from "./loaders";
import { assertChargePostingDestination, assertResolvedHistoricalLinks } from "./guards";
import type { DbTransaction } from "../../../db";
import type { computeRemainingFraction, loadCostInputs } from "./loaders";
import type { PostOffloadMutationParams } from "./types";
import type { FactoryContainer } from "@shared/schema";

export type ComputeRemainingFractionResult = Awaited<ReturnType<typeof computeRemainingFraction>>;

export type LoadCostInputsResult = Awaited<ReturnType<typeof loadCostInputs>>;

export async function applyPostOffloadChargeEditStep1(
  params: {
    params: PostOffloadMutationParams;
    companyId: PostOffloadMutationParams["companyId"];
    tx: DbTransaction;
    containerId: PostOffloadMutationParams["containerId"];
    container: FactoryContainer;
    commissionRecord: LoadCostInputsResult["commissionRecord"];
    otherChargeRows: LoadCostInputsResult["otherChargeRows"];
    userId: PostOffloadMutationParams["userId"];
    dFraction: ComputeRemainingFractionResult["dFraction"];
    supplierRemainingKg: number;
    supplierLockedRateBefore: string | null;
    supplierId: number | null;
    txDate: PostOffloadMutationParams["txDate"];
    dReceivedKg: ComputeRemainingFractionResult["dReceivedKg"];
    dRemainingKg: ComputeRemainingFractionResult["dRemainingKg"];
  }["params"],
  companyId: {
    params: PostOffloadMutationParams;
    companyId: PostOffloadMutationParams["companyId"];
    tx: DbTransaction;
    containerId: PostOffloadMutationParams["containerId"];
    container: FactoryContainer;
    commissionRecord: LoadCostInputsResult["commissionRecord"];
    otherChargeRows: LoadCostInputsResult["otherChargeRows"];
    userId: PostOffloadMutationParams["userId"];
    dFraction: ComputeRemainingFractionResult["dFraction"];
    supplierRemainingKg: number;
    supplierLockedRateBefore: string | null;
    supplierId: number | null;
    txDate: PostOffloadMutationParams["txDate"];
    dReceivedKg: ComputeRemainingFractionResult["dReceivedKg"];
    dRemainingKg: ComputeRemainingFractionResult["dRemainingKg"];
  }["companyId"],
  tx: {
    params: PostOffloadMutationParams;
    companyId: PostOffloadMutationParams["companyId"];
    tx: DbTransaction;
    containerId: PostOffloadMutationParams["containerId"];
    container: FactoryContainer;
    commissionRecord: LoadCostInputsResult["commissionRecord"];
    otherChargeRows: LoadCostInputsResult["otherChargeRows"];
    userId: PostOffloadMutationParams["userId"];
    dFraction: ComputeRemainingFractionResult["dFraction"];
    supplierRemainingKg: number;
    supplierLockedRateBefore: string | null;
    supplierId: number | null;
    txDate: PostOffloadMutationParams["txDate"];
    dReceivedKg: ComputeRemainingFractionResult["dReceivedKg"];
    dRemainingKg: ComputeRemainingFractionResult["dRemainingKg"];
  }["tx"],
  containerId: {
    params: PostOffloadMutationParams;
    companyId: PostOffloadMutationParams["companyId"];
    tx: DbTransaction;
    containerId: PostOffloadMutationParams["containerId"];
    container: FactoryContainer;
    commissionRecord: LoadCostInputsResult["commissionRecord"];
    otherChargeRows: LoadCostInputsResult["otherChargeRows"];
    userId: PostOffloadMutationParams["userId"];
    dFraction: ComputeRemainingFractionResult["dFraction"];
    supplierRemainingKg: number;
    supplierLockedRateBefore: string | null;
    supplierId: number | null;
    txDate: PostOffloadMutationParams["txDate"];
    dReceivedKg: ComputeRemainingFractionResult["dReceivedKg"];
    dRemainingKg: ComputeRemainingFractionResult["dRemainingKg"];
  }["containerId"],
  container: {
    params: PostOffloadMutationParams;
    companyId: PostOffloadMutationParams["companyId"];
    tx: DbTransaction;
    containerId: PostOffloadMutationParams["containerId"];
    container: FactoryContainer;
    commissionRecord: LoadCostInputsResult["commissionRecord"];
    otherChargeRows: LoadCostInputsResult["otherChargeRows"];
    userId: PostOffloadMutationParams["userId"];
    dFraction: ComputeRemainingFractionResult["dFraction"];
    supplierRemainingKg: number;
    supplierLockedRateBefore: string | null;
    supplierId: number | null;
    txDate: PostOffloadMutationParams["txDate"];
    dReceivedKg: ComputeRemainingFractionResult["dReceivedKg"];
    dRemainingKg: ComputeRemainingFractionResult["dRemainingKg"];
  }["container"],
  commissionRecord: {
    params: PostOffloadMutationParams;
    companyId: PostOffloadMutationParams["companyId"];
    tx: DbTransaction;
    containerId: PostOffloadMutationParams["containerId"];
    container: FactoryContainer;
    commissionRecord: LoadCostInputsResult["commissionRecord"];
    otherChargeRows: LoadCostInputsResult["otherChargeRows"];
    userId: PostOffloadMutationParams["userId"];
    dFraction: ComputeRemainingFractionResult["dFraction"];
    supplierRemainingKg: number;
    supplierLockedRateBefore: string | null;
    supplierId: number | null;
    txDate: PostOffloadMutationParams["txDate"];
    dReceivedKg: ComputeRemainingFractionResult["dReceivedKg"];
    dRemainingKg: ComputeRemainingFractionResult["dRemainingKg"];
  }["commissionRecord"],
  otherChargeRows: {
    params: PostOffloadMutationParams;
    companyId: PostOffloadMutationParams["companyId"];
    tx: DbTransaction;
    containerId: PostOffloadMutationParams["containerId"];
    container: FactoryContainer;
    commissionRecord: LoadCostInputsResult["commissionRecord"];
    otherChargeRows: LoadCostInputsResult["otherChargeRows"];
    userId: PostOffloadMutationParams["userId"];
    dFraction: ComputeRemainingFractionResult["dFraction"];
    supplierRemainingKg: number;
    supplierLockedRateBefore: string | null;
    supplierId: number | null;
    txDate: PostOffloadMutationParams["txDate"];
    dReceivedKg: ComputeRemainingFractionResult["dReceivedKg"];
    dRemainingKg: ComputeRemainingFractionResult["dRemainingKg"];
  }["otherChargeRows"],
  userId: {
    params: PostOffloadMutationParams;
    companyId: PostOffloadMutationParams["companyId"];
    tx: DbTransaction;
    containerId: PostOffloadMutationParams["containerId"];
    container: FactoryContainer;
    commissionRecord: LoadCostInputsResult["commissionRecord"];
    otherChargeRows: LoadCostInputsResult["otherChargeRows"];
    userId: PostOffloadMutationParams["userId"];
    dFraction: ComputeRemainingFractionResult["dFraction"];
    supplierRemainingKg: number;
    supplierLockedRateBefore: string | null;
    supplierId: number | null;
    txDate: PostOffloadMutationParams["txDate"];
    dReceivedKg: ComputeRemainingFractionResult["dReceivedKg"];
    dRemainingKg: ComputeRemainingFractionResult["dRemainingKg"];
  }["userId"]
) {
  const { chargeId, chargeData, accountingCtx, expectedVersion } = params;
  if (!chargeId) throw new Error("chargeId is required for EDIT");
  if (!chargeData) throw new Error("chargeData is required for EDIT");
  assertChargePostingDestination(
    companyId,
    chargeData,
    accountingCtx,
    "Charge editing requires a valid same-company ledger destination; no unposted charge changes are permitted."
  );

  // Lock the charge row FOR UPDATE
  const [rawCharge] = await tx
    .select()
    .from(factoryOffloadAdditionalCharges)
    .where(
      and(
        eq(factoryOffloadAdditionalCharges.id, chargeId),
        eq(factoryOffloadAdditionalCharges.companyId, companyId),
        isNull(factoryOffloadAdditionalCharges.deletedAt)
      )
    )
    .for("update");
  if (!rawCharge) throw new Error("Charge not found or already undone");
  if (expectedVersion !== undefined && rawCharge.version !== expectedVersion) {
    const err: Error & { status?: number } = new Error("Charge was modified by another request — please retry");
    err.status = 409;
    throw err;
  }

  // Resolve legacy accounting links if needed
  const chargeRow = await resolveLegacyPostOffloadAccountingLinks(tx, companyId, containerId, rawCharge);
  assertResolvedHistoricalLinks(chargeRow);

  // Compute OLD canonical cost (all active charges, including old version of this one)
  const activeCharges = await loadActiveCharges(tx, companyId, containerId);
  const oldCost = computeCorrectContainerCost(container, activeCharges, commissionRecord, otherChargeRows);
  if (oldCost.fxUnresolved) throw new Error(`FX rate unresolved for container ${container.containerNumber}`);

  // Update the charge row in-place
  await tx
    .update(factoryOffloadAdditionalCharges)
    .set({
      description: chargeData.description,
      amount: String(chargeData.amount),
      currencyCode: chargeData.currencyCode,
      fxRateToUsd: String(chargeData.fxRateToUsd),
      fxRateConfirmed: chargeData.fxRateConfirmed,
      fxRateDate: chargeData.fxRateDate || null,
      ledgerAccountId: chargeData.ledgerAccountId,
      supplierId: chargeData.supplierId,
      updatedByUserId: userId || null,
      updatedAt: new Date(),
      version: (chargeRow.version || 1) + 1,
    })
    .where(eq(factoryOffloadAdditionalCharges.id, chargeId));
  return { chargeId, chargeData, accountingCtx, chargeRow, oldCost };
}
