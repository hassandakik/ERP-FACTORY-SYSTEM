// Extracted from ./applyEdit.ts
import { and, eq } from "drizzle-orm";
import { factorySuppliers, factoryDaybookEntries } from "../../../../shared/schema";
import { writeDaybookEntry } from "../../../routes/factory/helpers/_helpers";
import type { DbTransaction } from "../../../db";
import type { PostOffloadMutationParams } from "./types";
import type { FactoryContainer } from "@shared/schema";
import type { lockAndUpdatePostOffloadCharge } from "./lockAndUpdatePostOffloadCharge";
import { type LoadCostInputsResult, type ComputeRemainingFractionResult } from "./lockAndUpdatePostOffloadCharge";

export async function syncPostOffloadChargeDaybookEntry(
  {
    chargeRow,
    chargeData,
    chargeId,
  }: Pick<Awaited<ReturnType<typeof lockAndUpdatePostOffloadCharge>>, "chargeRow" | "chargeData" | "chargeId">,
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
  txDate: {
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
  }["txDate"],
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
  }["containerId"]
) {
  // Capture supplier rate after cascade
  let supplierLockedRateAfter: string | null = null;
  if (supplierId) {
    const [supAfter] = await tx
      .select({ rate: factorySuppliers.currentRawMaterialCostPerKgUsd })
      .from(factorySuppliers)
      .where(and(eq(factorySuppliers.id, supplierId), eq(factorySuppliers.companyId, companyId)));
    supplierLockedRateAfter = supAfter?.rate ?? null;
  }

  // ── Update daybook entry in-place ──────────────────────────────────────
  let newDaybookEntryId = chargeRow.daybookEntryId;
  if (chargeRow.daybookEntryId) {
    const chargeAmountUsd =
      chargeData.currencyCode === "USD" ? chargeData.amount : chargeData.amount * chargeData.fxRateToUsd;
    await tx
      .update(factoryDaybookEntries)
      .set({
        txDate,
        description: `${chargeData.description} (post-offload) — container ${container.containerNumber}`,
        currencyCode: chargeData.currencyCode,
        amountCurrency: String(chargeData.amount),
        fxRateToUsd: String(chargeData.fxRateToUsd),
        amountUsd: String(chargeAmountUsd),
        metaJson: JSON.stringify({
          containerId,
          sourceType: "POST_OFFLOAD_ADDITIONAL",
          chargeId,
        }),
      })
      .where(eq(factoryDaybookEntries.id, chargeRow.daybookEntryId));
  } else {
    // No prior daybook entry — create one now
    const entry = await writeDaybookEntry(tx, {
      companyId,
      txDate,
      txType: "OTHER_CHARGE",
      referenceId: containerId,
      referenceTable: "factory_containers",
      description: `${chargeData.description} (post-offload) — container ${container.containerNumber}`,
      currencyCode: chargeData.currencyCode,
      amountCurrency: chargeData.amount,
      fxRateToUsd: chargeData.fxRateToUsd,
      metaJson: JSON.stringify({
        containerId,
        sourceType: "POST_OFFLOAD_ADDITIONAL",
        chargeId,
      }),
    });
    newDaybookEntryId = entry.id;
  }
  return { supplierLockedRateAfter, newDaybookEntryId };
}
