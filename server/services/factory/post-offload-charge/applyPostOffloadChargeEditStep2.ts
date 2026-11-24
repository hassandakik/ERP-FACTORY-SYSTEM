// Extracted from ./applyEdit.ts
import { computeCorrectContainerCost } from "../raw-stock-recalc";
import { loadActiveCharges } from "./loaders";
import type { DbTransaction } from "../../../db";
import type { PostOffloadMutationParams } from "./types";
import type { FactoryContainer } from "@shared/schema";
import { type LoadCostInputsResult, type ComputeRemainingFractionResult } from "./applyPostOffloadChargeEditStep1";

export async function applyPostOffloadChargeEditStep2(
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
  }["otherChargeRows"]
) {
  // Compute NEW canonical cost (reload active charges — now reflects the edit)
  const updatedActiveCharges = await loadActiveCharges(tx, companyId, containerId);
  const newCost = computeCorrectContainerCost(container, updatedActiveCharges, commissionRecord, otherChargeRows);
  if (newCost.fxUnresolved) throw new Error(`FX rate unresolved for container ${container.containerNumber}`);
  return { newCost };
}
