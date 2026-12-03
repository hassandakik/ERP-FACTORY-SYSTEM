/**
 * Persist a partial or full offload and its internal accounting movement.
 * This is not an HTTP route. Activation depends on all stock writers honoring
 * the same batch ledger and company/location permissions.
 */
import Decimal from "decimal.js";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { locations, retailStockOperations } from "@shared/schema";
import { db } from "../../db";
import { addMovement, lockInventoryRow, setInventoryQuantity } from "./retailStockLedger";
import { ensureRetailAccountingSettingsTx } from "./retailAccountingSettingsService";
import { postRetailJournalTx, type RetailJournalActor } from "./retailLedgerPosting";
import { readSubmittedSack, exactSackRangeValue } from "./retailSackBatchModel";
import { transitionRetailSackRanges } from "./retailSackRangeTransitions.mjs";
import { createHash } from "node:crypto";

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const sackOffloadSchema = z.strictObject({
  idempotencyKey: z.string().trim().min(12).max(191),
  expectedVersion: z.number().int().nonnegative(),
  toLocationId: id,
  lines: z.array(z.strictObject({ variantId: id, quantity: id })).min(1).max(50000),
});

export async function offloadSubmittedSack(
  companyId: number, sackId: number, raw: unknown, actor: RetailJournalActor
) {
  const input = sackOffloadSchema.parse(raw);
  const totals = new Map<number, number>();
  for (const line of input.lines) {
    if (totals.has(line.variantId)) throw new Error("Duplicate offload variant");
    totals.set(line.variantId, line.quantity);
  }
  const lines = [...totals].sort((a,b) => a[0]-b[0]);
  const fingerprint = createHash("sha256").update(JSON.stringify({ sackId, ...input, lines })).digest("hex");
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${20261024}, ${companyId})`);
    const [previous] = await tx.select().from(retailStockOperations).where(and(
      eq(retailStockOperations.companyId, companyId),
      eq(retailStockOperations.idempotencyKey, input.idempotencyKey)
    )).limit(1);
    if (previous) {
      if (previous.operationType !== "sack_offload" || previous.metadata.fingerprint !== fingerprint) {
        throw new Error("Request ID already used");
      }
      return { ...previous.metadata, replayed: true };
    }
    const [operation] = await tx.select().from(retailStockOperations).where(and(
      eq(retailStockOperations.companyId, companyId),
      eq(retailStockOperations.id, sackId),
      eq(retailStockOperations.operationType, "pending_sack")
    )).limit(1).for("update");
    if (!operation) throw new Error("Sack not found");
    const sack = readSubmittedSack(sackId, operation.metadata);
    if (sack.version !== input.expectedVersion) throw new Error("Sack changed; reload before offloading");
    if (sack.locationId === input.toLocationId) throw new Error("Main location must differ from receiving location");
    const ownedLocations = await tx.select({ id: locations.id }).from(locations).where(and(
      eq(locations.companyId, companyId), eq(locations.active, true),
      inArray(locations.id, [sack.locationId, input.toLocationId])
    ));
    if (ownedLocations.length !== 2) throw new Error("Both locations must be active in the company");

    let batches = sack.batches;
    const valueByVariant = new Map<number, Decimal>();
    let movedQuantity = 0;
    let movedValue = new Decimal(0);
    for (const [variantId, quantity] of lines) {
      const plan = transitionRetailSackRanges(batches, {
        type: "offload", sackId, variantId, locationId: sack.locationId,
        toLocationId: input.toLocationId, quantity,
      });
      // The planner preserves extra fields at runtime, including barcode.
      batches = readSubmittedSack(sackId, { ...sack, batches: plan.ranges }).batches;
      const movedKeys = new Set(plan.moved.map(r => `${r.rowNumber}:${r.offset}`));
      const value = batches.filter(r => movedKeys.has(`${r.rowNumber}:${r.offset}`))
        .reduce((sum, range) => sum.plus(exactSackRangeValue(sack, range)), new Decimal(0));
      valueByVariant.set(variantId, value);
      movedQuantity += quantity;
      movedValue = movedValue.plus(value);
    }
    const [event] = await tx.insert(retailStockOperations).values({
      companyId, operationType: "sack_offload", idempotencyKey: input.idempotencyKey,
      referenceId: String(sackId), createdBy: actor.userId, metadata: {},
    }).returning({ id: retailStockOperations.id });
    if (!event) throw new Error("Offload event was not created");
    let sourceDelta = new Decimal(0), destinationDelta = new Decimal(0);
    for (const [variantId, quantity] of lines) {
      // Lock both location rows in stable order to avoid inversion.
      const firstId = Math.min(sack.locationId, input.toLocationId);
      const secondId = Math.max(sack.locationId, input.toLocationId);
      const first = await lockInventoryRow(tx, companyId, variantId, firstId);
      const second = await lockInventoryRow(tx, companyId, variantId, secondId);
      const source = firstId === sack.locationId ? first : second;
      const destination = firstId === sack.locationId ? second : first;
      if (source.quantity < quantity || destination.quantity < 0) throw new Error("Insufficient or negative aggregate stock");
      const value = valueByVariant.get(variantId);
      if (!value) throw new Error("Missing offload valuation");
      const oldSourceValue = new Decimal(source.quantity).times(source.averageCost);
      const oldDestinationValue = new Decimal(destination.quantity).times(destination.averageCost);
      const sourceQty = new Decimal(source.quantity).minus(quantity);
      const destQty = new Decimal(destination.quantity).plus(quantity);
      const sourceValue = oldSourceValue.minus(value);
      if (sourceValue.toDecimalPlaces(2).lt(0) || (sourceQty.isZero() && !sourceValue.toDecimalPlaces(2).isZero())) {
        throw new Error("Existing aggregate stock value disagrees with sack allocation");
      }
      const sourceAverage = sourceQty.isZero() ? new Decimal(0) :
        Decimal.max(0, sourceValue).div(sourceQty).toDecimalPlaces(6);
      const destAverage = oldDestinationValue.plus(value).div(destQty).toDecimalPlaces(6);
      sourceDelta = sourceDelta.plus(sourceQty.times(sourceAverage).minus(oldSourceValue));
      destinationDelta = destinationDelta.plus(destQty.times(destAverage).minus(oldDestinationValue));
      await setInventoryQuantity(tx, companyId, variantId, sack.locationId, sourceQty.toNumber(), sourceAverage.toNumber());
      await setInventoryQuantity(tx, companyId, variantId, input.toLocationId, destQty.toNumber(), destAverage.toNumber());
      for (const movement of [
        { locationId: sack.locationId, movementType: "transfer_out", before: source.quantity, after: sourceQty.toNumber(), quantityDelta: -quantity },
        { locationId: input.toLocationId, movementType: "transfer_in", before: destination.quantity, after: destQty.toNumber(), quantityDelta: quantity },
      ]) {
        await addMovement(tx, {
          companyId, variantId, ...movement, eventKey: `sack-offload:${event.id}:${variantId}:${movement.movementType}`,
          referenceType: "sack_offload", referenceId: event.id, createdBy: actor.userId,
          metadata: { sackId, sackReference: sack.sackReference, baseValue: value.toFixed(6) },
        });
      }
    }
    if (!sourceDelta.toDecimalPlaces(2).eq(movedValue.negated().toDecimalPlaces(2)) ||
        !destinationDelta.toDecimalPlaces(2).eq(movedValue.toDecimalPlaces(2))) {
      throw new Error("Offload cannot reconcile exact cost to aggregate stock");
    }
    const sourceAccounts = await ensureRetailAccountingSettingsTx(tx, companyId, sack.locationId);
    const destAccounts = await ensureRetailAccountingSettingsTx(tx, companyId, input.toLocationId);
    const voucherId = await postRetailJournalTx(tx, {
      companyId, locationId: input.toLocationId, voucherNumber: `RETAIL-SACK-OFF-${event.id}`,
      sourceType: "retail-sack-offload", sourceId: String(event.id),
      description: `Offload sack ${sack.sackReference}`, actor, reason: "Internal sack transfer",
      lines: [
        { ledgerAccountId: sourceAccounts.inventoryAssetLedgerAccountId, amount: movedValue.negated(), narration: "Receiving stock out" },
        { ledgerAccountId: destAccounts.inventoryAssetLedgerAccountId, amount: movedValue, narration: "Main stock in" },
      ],
    });
    const metadata = {
      fingerprint, operationId: event.id, sackId, fromLocationId: sack.locationId,
      toLocationId: input.toLocationId, lines: input.lines, movedQuantity, movedValue: movedValue.toFixed(6),
      version: sack.version + 1, voucherId,
    };
    await tx.update(retailStockOperations).set({
      metadata: { ...operation.metadata, batches, version: sack.version + 1 },
    }).where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, sackId)));
    await tx.update(retailStockOperations).set({ metadata }).where(and(
      eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, event.id)
    ));
    return { ...metadata, replayed: false };
  });
}
