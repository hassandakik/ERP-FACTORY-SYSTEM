// Extracted from ./execute.ts to keep that module under the source-size cap.
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import * as schema from "@shared/schema";
import { offloadMovement } from "./offloadMovement";
import { reverseExistingOffload } from "./reverse";
import { nextCanonicalSourceRevision } from "../../inventory/canonicalSourceRevision";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { postSupplierPartnerJournals } from "./sp-journals";
import { ContainerOffloadLifecycleInput } from "./types";
import { firstRow } from "../../../lib/queryResult";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { postInventoryMovementJournalTx } from "../../accounting/perpetualInventory/inventoryMovementJournal";
import { setInventoryValuationTx } from "../../inventory/inventory-balance-writes/inventoryBalanceWrites";
import {
  isPreCutoverOffloadChangeTx,
  postPreCutoverOffloadMovementTx,
  syncContainerStockInTx,
} from "../../accounting/perpetualInventory/stockReceipts";
import {
  canonicalStockMovementAdapter,
  type InventoryLockRow,
  type OffloadCostCorrectionApprover,
} from "./assertOffloadCurrencyValuedTx";
import { prepareContainerOffloadLifecycle } from "./prepareContainerOffloadLifecycle";
import { executeContainerOffloadLifecycleTxDownstreamGuard } from "./executeContainerOffloadLifecycleTxDownstreamGuard";
import { recordContainerOffloadTx } from "./recordContainerOffloadTx";

export async function persistContainerOffloadLifecycle(
  {
    additionalCostPerBale,
    container,
    correctionLines,
    entries,
    existingOffload,
    lineItems,
    previousBeforeCutover,
    previousOffloadDate,
    purchaseOrders,
    requestsCorrection,
    roundingDifference,
    storedItems,
    totalBales,
    totalCharges,
    validCorrectionIds,
  }: Pick<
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
  >,
  tx: DbTransaction,
  input: ContainerOffloadLifecycleInput & OffloadCostCorrectionApprover
) {
  await executeContainerOffloadLifecycleTxDownstreamGuard(existingOffload, {
    tx,
    entries,
    additionalCostPerBale,
    roundingDifference,
    requestsCorrection,
    input,
  });

  let reversalDelta: Decimal = new MoneyDecimal(0);
  if (existingOffload) {
    reversalDelta = await reverseExistingOffload(tx, container, existingOffload, lineItems);
  }
  for (const correction of input.inventoryCostCorrections ?? []) {
    if (!(correction.correctRate > 0) || !validCorrectionIds.has(correction.stockItemId)) continue;
    const correctionRows = await tx.execute(
      sql`SELECT * FROM inventory WHERE location_id = ${input.locationId} AND stock_item_id = ${correction.stockItemId} FOR UPDATE`
    );
    const row = firstRow<InventoryLockRow & { average_rate: string }>(correctionRows);
    if (!row) continue;
    const existingQuantity = toMoney(row.quantity);
    if (!existingQuantity.gt(0)) continue;
    const correctRate = toMoney(correction.correctRate);
    const correctedValue = existingQuantity.times(correctRate).toDecimalPlaces(2);
    const valueDelta = correctedValue.minus(toMoney(row.total_value));
    await setInventoryValuationTx(tx, {
      companyId: input.companyId,
      locationId: input.locationId,
      stockItemId: correction.stockItemId,
      before: { id: row.id, quantity: row.quantity, averageRate: row.average_rate, totalValue: row.total_value },
      averageRate: correctRate.toFixed(7),
      totalValue: correctedValue.toFixed(2),
    });
    correctionLines.push({
      stockItemId: correction.stockItemId,
      locationId: input.locationId,
      valueDelta: valueDelta.toFixed(2),
    });
  }

  const recordedOffload = await recordContainerOffloadTx(
    entries,
    additionalCostPerBale,
    roundingDifference,
    tx,
    input,
    storedItems,
    purchaseOrders,
    container,
    totalCharges,
    totalBales
  );
  const { offload } = recordedOffload;

  const canonicalRevision = await nextCanonicalSourceRevision(
    tx,
    input.companyId,
    "container-offload",
    String(offload.id)
  );

  for (const item of storedItems) {
    await tx.insert(schema.containerOffloadItems).values({
      offloadId: offload.id,
      stockItemId: item.stockItemId,
      quantity: item.quantity.toFixed(3),
      rate: item.rate.toFixed(2),
      totalValue: item.totalValue.toFixed(2),
      valueMoved: item.valueMoved.toFixed(2),
      cogsVariance: item.cogsVariance.toFixed(2),
    });

    // Canonical evidence for the stock this offload received, on the same
    // transaction that applied it above. The rate is the container's
    // weighted cost after charges — the value the offload actually stored —
    // so the journal and the offload line agree by construction.
    //
    // A replace-only offload re-runs against the same container, so the
    // batch takes the next revision index rather than colliding with the
    // evidence the previous offload recorded.
    if (!item.quantity.isZero()) {
      await postStockMovementTx(
        tx,
        {
          companyId: input.companyId,
          stockItemId: item.stockItemId,
          ...offloadMovement("received", item.quantity, input.locationId),
          unitCost: item.rate.toFixed(2),
          occurredAt: new Date().toISOString(),
          source: {
            sourceType: "container-offload",
            sourceId: String(offload.id),
            idempotencyKey: `container-offload:${offload.id}:rev${canonicalRevision}:${item.stockItemId}`,
          },
          allowNegativeStock: true,
        },
        canonicalStockMovementAdapter
      );
    }
  }

  // Perpetual inventory (wave 11): the cost corrections revalue the stock on hand.
  await postInventoryMovementJournalTx(tx, {
    companyId: input.companyId,
    sourceType: "offload-cost-correction",
    sourceId: offload.id,
    date: input.offloadDate,
    reference: `Container ${container.containerNumber}`,
    lines: correctionLines,
    offsetAccountCode: "INVENTORY_REVALUATION",
    narration: "Stock cost corrected at offload",
    locationId: input.locationId,
  });
  await postSupplierPartnerJournals(tx, container, purchaseOrders, input);
  // Perpetual inventory (wave 8.2): the received stock moves to the ledger.
  await syncContainerStockInTx(tx, input.companyId, input.containerId);
  if (previousBeforeCutover) {
    // Wave 15 (C1): the edit of an offload dated before the cut-over. A new
    // date before it keeps the stock out of STOCK-IN, so the whole change is
    // journalled; a new date on or after it is STOCK-IN's, so only the
    // reversal of the old receipt is.
    const newBeforeCutover = await isPreCutoverOffloadChangeTx(tx, input.companyId, input.offloadDate);
    const received = storedItems.reduce<Decimal>((sum, item) => sum.plus(item.valueMoved), new MoneyDecimal(0));
    const resolveValueDelta = () => (newBeforeCutover ? reversalDelta.plus(received) : reversalDelta);
    await postPreCutoverOffloadMovementTx(tx, {
      companyId: input.companyId,
      containerId: input.containerId,
      containerNumber: container.containerNumber,
      offloadDate: previousOffloadDate,
      locationId: input.locationId,
      valueDelta: resolveValueDelta(),
      mode: "inPlace",
      reason: "Offload edited",
    });
  }
  return { offload };
}
