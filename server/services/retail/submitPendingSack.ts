/**
 * Transaction-owned submission of an already posted pending sack. Not exposed
 * until the batch stock read/write paths, sale guard and route access rules
 * are integrated. No supplier payable is posted by submission.
 */
import Decimal from "decimal.js";
import { and, eq, sql } from "drizzle-orm";
import { locations, retailStockOperations } from "@shared/schema";
import { db } from "../../db";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { ensureRetailAccountingSettingsTx } from "./retailAccountingSettingsService";
import { addMovement, lockInventoryRow, setInventoryQuantity } from "./retailStockLedger";
import { writeRetailSupplierCatalogBatchTx } from "./retailSupplierCatalogBatch";
import { allocateRetailSackCost } from "./retailSackCostAllocation.mjs";
import { validateSackContentMediaTx } from "./validateSackContentsTx";
import { pendingSackStoredMetadata } from "./retailPendingSackService";
import { postRetailJournalTx, type RetailJournalActor } from "./retailLedgerPosting";

export async function submitPendingSack(
  companyId: number, operationId: number, expectedVersion: number, actor: RetailJournalActor
) {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) throw new Error("Invalid sack version");
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${20261024}, ${companyId})`);
    const [operation] = await tx.select().from(retailStockOperations).where(and(
      eq(retailStockOperations.companyId, companyId),
      eq(retailStockOperations.id, operationId),
      eq(retailStockOperations.operationType, "pending_sack")
    )).limit(1).for("update");
    if (!operation) throw new Error("Pending sack not found");
    if (operation.metadata.status === "submitted" && operation.metadata.submittedVersion === expectedVersion) {
      return { operationId, replayed: true, ...operation.metadata };
    }
    const meta = pendingSackStoredMetadata.parse(operation.metadata);
    if (meta.version !== expectedVersion) throw new Error("Sack contents changed; reload before submitting");
    await validateSackContentMediaTx(tx, companyId, meta.contents);
    const [location] = await tx.select({ id: locations.id }).from(locations).where(and(
      eq(locations.companyId, companyId), eq(locations.id, meta.locationId), eq(locations.active, true)
    )).limit(1);
    if (!location) throw new Error("Receiving location is no longer active");
    const allocation = allocateRetailSackCost(meta.baseTotal, meta.contents);
    const allocations = new Map(allocation.lines.map(line => [line.rowNumber, line]));
    const baseTotal = new Decimal(meta.baseTotal);
    if (baseTotal.gt(0) && (!meta.voucherId || !meta.pendingAccountId)) {
      throw new Error("Missing confirmed supplier payable evidence");
    }
    const catalog = await writeRetailSupplierCatalogBatchTx(tx, companyId,
      meta.contents.map(line => {
        const cost = allocations.get(line.rowNumber);
        if (!cost) throw new Error("Incomplete sack allocation");
        return { ...line, costPrice: new Decimal(cost.totalCost).div(cost.quantity).toDecimalPlaces(6).toNumber() };
      }), { sack: true }
    );
    const variants = new Map<number, { quantity: number; value: Decimal }>();
    const batches = meta.contents.map((line, index) => {
      const cost = allocations.get(line.rowNumber);
      const assigned = catalog.rows[index];
      if (!cost || !assigned || assigned.rowNumber !== line.rowNumber) throw new Error("Sack catalog allocation mismatch");
      const previous = variants.get(assigned.variantId) ?? { quantity: 0, value: new Decimal(0) };
      variants.set(assigned.variantId, {
        quantity: previous.quantity + cost.quantity,
        value: previous.value.plus(cost.totalCost),
      });
      return {
        sackId: operationId, rowNumber: line.rowNumber, variantId: assigned.variantId, barcode: assigned.barcode,
        locationId: meta.locationId, offset: 0, quantity: cost.quantity, status: "receiving" as const,
        originalQuantity: cost.quantity, unitCostFloor: cost.unitCostFloor,
        higherCostQuantity: cost.higherCostQuantity, totalCost: cost.totalCost,
      };
    });
    let aggregateDelta = new Decimal(0);
    for (const [variantId, addition] of [...variants].sort((a, b) => a[0] - b[0])) {
      const before = await lockInventoryRow(tx, companyId, variantId, meta.locationId);
      if (before.quantity < 0) throw new Error("Resolve negative receiving inventory before submitting this sack");
      const previousValue = new Decimal(before.quantity).times(before.averageCost);
      const quantity = new Decimal(before.quantity).plus(addition.quantity);
      const average = previousValue.plus(addition.value).div(quantity).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
      aggregateDelta = aggregateDelta.plus(quantity.times(average).minus(previousValue));
      await setInventoryQuantity(tx, companyId, variantId, meta.locationId, quantity.toNumber(), average.toNumber());
      await addMovement(tx, {
        companyId, variantId, locationId: meta.locationId, movementType: "receive",
        before: before.quantity, after: quantity.toNumber(), quantityDelta: addition.quantity,
        eventKey: `pending-sack:${operationId}:submit:${variantId}`,
        referenceType: "pending_sack", referenceId: operationId, createdBy: actor.userId,
        metadata: { sackId: operationId, sackReference: meta.sackReference, baseValue: addition.value.toFixed(6) },
      });
    }
    // The current aggregate ledger is six-decimal average cost. Refuse a
    // receipt that cannot reconcile at ledger precision; replacing that
    // projection with the exact batch ledger is a separate required gate.
    if (!aggregateDelta.toDecimalPlaces(2).eq(baseTotal.toDecimalPlaces(2))) {
      throw new Error("Aggregate inventory precision cannot reconcile the sack; batch ledger integration required");
    }
    const settings = await ensureRetailAccountingSettingsTx(tx, companyId, meta.locationId);
    let reclassificationVoucherId: number | null = null;
    if (baseTotal.gt(0)) {
      if (settings.inventoryAssetLedgerAccountId === meta.pendingAccountId) throw new Error("Pending and receiving accounts must differ");
      reclassificationVoucherId = await postRetailJournalTx(tx, {
        companyId, locationId: meta.locationId, voucherNumber: `RETAIL-SACK-SUB-${operationId}`,
        sourceType: "retail-sack-submission", sourceId: String(operationId),
        description: `Allocate pending sack ${meta.sackReference} to retail stock`,
        voucherDate: await companyBusinessDate(companyId, tx),
        actor, reason: "Submit pending sack contents",
        lines: [
          { ledgerAccountId: settings.inventoryAssetLedgerAccountId, amount: baseTotal, narration: "Received retail stock" },
          { ledgerAccountId: meta.pendingAccountId, amount: baseTotal.negated(), narration: "Clear pending sack stock" },
        ],
      });
      if (!reclassificationVoucherId) throw new Error("Sack reclassification voucher missing");
    }
    const metadata = {
      ...operation.metadata, status: "submitted", submittedVersion: meta.version,
      version: meta.version + 1, submittedAt: new Date().toISOString(), submittedBy: actor.userId,
      quantity: allocation.quantity, allocation, batches, reclassificationVoucherId,
    };
    await tx.update(retailStockOperations).set({ metadata }).where(and(
      eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)
    ));
    return { operationId, replayed: false, ...metadata };
  });
}
