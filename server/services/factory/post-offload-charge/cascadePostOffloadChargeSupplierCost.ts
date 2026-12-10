// Extracted from ./applyEdit.ts
import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { factorySuppliers } from "../../../../shared/schema";
import { cascadeContainerCostChange } from "../raw-stock-cost-cascade/rawStockCostCascade";
import { assertNoLaterSupplierCostEvents, updateContainerCost } from "./legacy-links";
import type { CascadeResult } from "../raw-stock-cost-cascade/rawStockCostCascade";
import type { DbTransaction } from "../../../db";
import type { PostOffloadMutationParams } from "./types";
import type { FactoryContainer } from "@shared/schema";
import type { computePostOffloadChargeDelta } from "./computePostOffloadChargeDelta";
import type { lockAndUpdatePostOffloadCharge } from "./lockAndUpdatePostOffloadCharge";
import type { computePostOffloadChargeNewCost } from "./computePostOffloadChargeNewCost";
import { type LoadCostInputsResult, type ComputeRemainingFractionResult } from "./lockAndUpdatePostOffloadCharge";

export async function cascadePostOffloadChargeSupplierCost(
  {
    dFullDelta,
    chargeRow,
    chargeData,
    newCost,
  }: Pick<ReturnType<typeof computePostOffloadChargeDelta>, "dFullDelta"> &
    Pick<Awaited<ReturnType<typeof lockAndUpdatePostOffloadCharge>>, "chargeRow" | "chargeData"> &
    Pick<Awaited<ReturnType<typeof computePostOffloadChargeNewCost>>, "newCost">,
  dFraction: {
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
  }["dFraction"],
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
  supplierRemainingKg: {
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
  }["supplierRemainingKg"],
  supplierLockedRateBefore: {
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
  }["supplierLockedRateBefore"],
  supplierId: {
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
  }["supplierId"],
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
  }["companyId"]
) {
  const dSupplierDelta = dFullDelta.times(dFraction);

  const isLegacyUnknownBaseline =
    chargeRow.supplierLockedRateBefore === null && params.legacyBaselineRate !== undefined;
  let cascadeResult: CascadeResult | null = null;

  // Update container cost
  await updateContainerCost(tx, containerId, newCost);

  // Supplier value before
  const dAuthKg = new Decimal(String(supplierRemainingKg));
  const supplierValueBeforeUsd = supplierLockedRateBefore
    ? new Decimal(supplierLockedRateBefore).times(dAuthKg).toFixed(6)
    : null;

  if (isLegacyUnknownBaseline) {
    // Legacy edit: directly set supplier rate using baseline + correct formula
    // Guard: no later supplier cost events
    if (supplierId) {
      await assertNoLaterSupplierCostEvents(tx, companyId, supplierId, new Date(chargeRow.createdAt));
      const chargeAmountUsd = new Decimal(String(chargeData.amount)).times(new Decimal(String(chargeData.fxRateToUsd)));
      const dSupplierInventoryValueDeltaUsd = chargeAmountUsd.times(dFraction);
      const dBaseRate = new Decimal(String(params.legacyBaselineRate));
      const dNewRate = dAuthKg.gt(0) ? dBaseRate.plus(dSupplierInventoryValueDeltaUsd.div(dAuthKg)) : dBaseRate;
      await tx
        .update(factorySuppliers)
        .set({ currentRawMaterialCostPerKgUsd: Decimal.max(0, dNewRate).toFixed(8), updatedAt: new Date() })
        .where(and(eq(factorySuppliers.id, supplierId), eq(factorySuppliers.companyId, companyId)));
      // Also cascade raw-stock cost change without touching supplier rate again
      cascadeResult = await cascadeContainerCostChange(
        tx,
        {
          companyId,
          containerId,
          newCostPerKg: newCost.costPerKg,
          newCostPerKgUsd: newCost.costPerKgUsd,
          skipSupplierRateUpdate: true,
        },
        { includeCompletedBatches: true }
      );
    }
  } else {
    // Normal edit cascade
    cascadeResult = await cascadeContainerCostChange(
      tx,
      {
        companyId,
        containerId,
        newCostPerKg: newCost.costPerKg,
        newCostPerKgUsd: newCost.costPerKgUsd,
        supplierInventoryValueDeltaUsdOverride: dSupplierDelta,
      },
      { includeCompletedBatches: true }
    );
  }
  return { dSupplierDelta, isLegacyUnknownBaseline, cascadeResult, dAuthKg, supplierValueBeforeUsd };
}
