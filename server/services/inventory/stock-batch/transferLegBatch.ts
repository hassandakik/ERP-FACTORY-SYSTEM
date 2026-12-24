/** One transfer leg inside a document batch: moveTransferLegConservedTx on the batch's balances. */
import {
  transferLegIssue,
  transferLegReceipt,
  type ConservedTransferLeg,
  type ConservedTransferResult,
} from "../conservedStockTransfer";
import { toMoney } from "../../../lib/money";
import type { InventoryBatch } from "./inventoryBatch";
import type { StockRowKey } from "./stockRowKeys";

export function moveTransferLegInBatch(
  batch: InventoryBatch,
  leg: Omit<ConservedTransferLeg, "companyId">
): ConservedTransferResult {
  const source = {
    stockItemId: leg.stockItemId,
    sourceVoucherType: leg.sourceVoucherType,
    sourceVoucherId: leg.sourceVoucherId,
  };
  const issue = batch.adjust({ ...source, locationId: leg.sourceLocationId, ...transferLegIssue(leg) });
  const { movement, ...moved } = transferLegReceipt(leg, issue);
  const receipt = batch.adjust({ ...source, locationId: leg.destinationLocationId, ...movement });
  return { ...moved, destinationDelta: toMoney(receipt.valueDelta) };
}

/** The stock rows of both ends of every leg. */
export function transferLegRowKeys(
  legs: ReadonlyArray<{ sourceLocationId: number; stockItemId: number }>,
  destinationLocationId: number
): StockRowKey[] {
  return legs.flatMap(({ sourceLocationId, stockItemId }) => [
    { locationId: sourceLocationId, stockItemId },
    { locationId: destinationLocationId, stockItemId },
  ]);
}
