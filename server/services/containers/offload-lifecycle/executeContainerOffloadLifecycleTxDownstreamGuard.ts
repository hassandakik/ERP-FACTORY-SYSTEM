// Extracted from ./execute.ts
// The checks run before reverseExistingOffload mutates inventory: cost-correction
// permission and the downstream-usage lock on a replayed receipt.
import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import * as schema from "@shared/schema";
import { offloadEconomicBasisChanged } from "./offloadCostBasisGuard";
import { ContainerOffloadLifecycleError, ContainerOffloadLifecycleInput, positiveIds } from "./types";
import {
  OFFLOAD_COST_CORRECTION_FORBIDDEN_CODE,
  OFFLOAD_COST_CORRECTION_FORBIDDEN_MESSAGE,
  OFFLOAD_COST_CORRECTION_ROLES,
  type OffloadCostCorrectionApprover,
} from "./assertOffloadCurrencyValuedTx";
import { prepareContainerOffloadLifecycle } from "./prepareContainerOffloadLifecycle";

export async function executeContainerOffloadLifecycleTxDownstreamGuard(
  existingOffload: Pick<
    Awaited<ReturnType<typeof prepareContainerOffloadLifecycle>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["existingOffload"],
  { tx, entries, additionalCostPerBale, roundingDifference, requestsCorrection, input }: OffloadGuardContext
) {
  // A legacy offload edit can reverse and re-receive the goods after they were
  // already sold, mixed, returned, or transferred. The new source value must
  // not silently diverge from historical relief and destination stock values.
  // All checks are performed BEFORE reverseExistingOffload mutates inventory.
  if (existingOffload) {
    const previousItems = await tx
      .select({
        stockItemId: schema.containerOffloadItems.stockItemId,
        quantity: schema.containerOffloadItems.quantity,
        totalValue: schema.containerOffloadItems.totalValue,
      })
      .from(schema.containerOffloadItems)
      .where(eq(schema.containerOffloadItems.offloadId, existingOffload.id));

    const proposedItems = entries.map(([stockItemId, item], index) => {
      let newValue = item.weightedRateSum.plus(item.totalQuantity.times(additionalCostPerBale)).toDecimalPlaces(2);
      if (index === entries.length - 1 && !roundingDifference.isZero()) {
        newValue = newValue.plus(roundingDifference);
      }
      return {
        stockItemId,
        quantity: item.totalQuantity.toFixed(3),
        totalValue: newValue.toFixed(2),
      };
    });
    const basisChanged =
      requestsCorrection ||
      previousItems.length === 0 ||
      offloadEconomicBasisChanged(previousItems, proposedItems, existingOffload.locationId, input.locationId);

    // Reversing/reposting a receipt can alter stock relief even when total
    // posted value appears unchanged. Never replay after downstream usage.
    const affectedItemIds = positiveIds([...previousItems, ...proposedItems].map((item) => item.stockItemId));
    if (affectedItemIds.length > 0) {
      const [salesAfterReceipt, transfersAfterReceipt, canonicalAfterReceipt] = await Promise.all([
        tx
          .select({ id: schema.salesItems.id })
          .from(schema.salesItems)
          .innerJoin(schema.vouchers, eq(schema.vouchers.id, schema.salesItems.voucherId))
          .where(
            and(
              eq(schema.vouchers.companyId, input.companyId),
              eq(schema.vouchers.optional, false),
              isNull(schema.vouchers.deletedAt),
              inArray(schema.salesItems.stockItemId, affectedItemIds)
            )
          )
          .limit(1),
        tx
          .select({ id: schema.stockTransferItems.id })
          .from(schema.stockTransferItems)
          .innerJoin(
            schema.stockTransferVouchers,
            eq(schema.stockTransferVouchers.id, schema.stockTransferItems.transferId)
          )
          .innerJoin(schema.vouchers, eq(schema.vouchers.id, schema.stockTransferVouchers.voucherId))
          .where(
            and(
              eq(schema.vouchers.companyId, input.companyId),
              eq(schema.vouchers.optional, false),
              isNull(schema.vouchers.deletedAt),
              eq(schema.stockTransferVouchers.inventoryApplied, true),
              inArray(schema.stockTransferItems.stockItemId, affectedItemIds)
            )
          )
          .limit(1),
        tx
          .select({ id: schema.canonicalStockMovements.id })
          .from(schema.canonicalStockMovements)
          .where(
            and(
              eq(schema.canonicalStockMovements.companyId, input.companyId),
              inArray(schema.canonicalStockMovements.stockItemId, affectedItemIds),
              notInArray(schema.canonicalStockMovements.sourceType, [
                "container-offload",
                "container-reverse-offload",
                "container_offload_reverse",
                "container_offload_reverse_legacy",
              ])
            )
          )
          .limit(1),
      ]);
      const matchesSalesAfterReceiptTransfers = () => salesAfterReceipt.length || transfersAfterReceipt.length || canonicalAfterReceipt.length;
      if (matchesSalesAfterReceiptTransfers()) {
        throw new ContainerOffloadLifecycleError(
          basisChanged
            ? "Stock from this container has sale, transfer, or adjustment history. Offload costs cannot be rewritten without an audited inventory-and-COGS correction."
            : "Stock from this container has downstream transactions. The receipt cannot be reversed and replayed; use an audited correction workflow.",
          409,
          "CONTAINER_OFFLOAD_DOWNSTREAM_COST_LOCKED"
        );
      }
    }
  }
  if (requestsCorrection && !OFFLOAD_COST_CORRECTION_ROLES.has(String(input.actorRole ?? ""))) {
    throw new ContainerOffloadLifecycleError(
      OFFLOAD_COST_CORRECTION_FORBIDDEN_MESSAGE,
      403,
      OFFLOAD_COST_CORRECTION_FORBIDDEN_CODE
    );
  }
}

type OffloadGuardContext = {
  tx: DbTransaction;
  entries: Pick<
    Awaited<ReturnType<typeof prepareContainerOffloadLifecycle>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["entries"];
  additionalCostPerBale: Pick<
    Awaited<ReturnType<typeof prepareContainerOffloadLifecycle>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["additionalCostPerBale"];
  roundingDifference: Pick<
    Awaited<ReturnType<typeof prepareContainerOffloadLifecycle>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["roundingDifference"];
  requestsCorrection: Pick<
    Awaited<ReturnType<typeof prepareContainerOffloadLifecycle>>,
    | "additionalCostPerBale"
    | "container"
    | "correctionLines"
    | "entries"
    | "existingOffload"
    | "lineItems"
    | "previousBeforeCutover"
    | "previousOffloadDate"
    | "purchaseOrders"
    | "requestsCorrection"
    | "roundingDifference"
    | "storedItems"
    | "totalBales"
    | "totalCharges"
    | "validCorrectionIds"
  >["requestsCorrection"];
  input: ContainerOffloadLifecycleInput & OffloadCostCorrectionApprover;
};
