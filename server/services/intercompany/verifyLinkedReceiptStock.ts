import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import {
  intercompanyAuditEvents,
  intercompanyDestinationReceipts,
  intercompanyDestinationReceiptItems,
  inventory,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { canonicalStockMovements } from "../inventory/canonicalStockMovementTables";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { linkedReceiptStockEvidence } from "./linkedReceiptStockEvidence";
import type { TradeData } from "./tradeSyncLoadTradeTx";

const id = z.number().int().positive().safe();
const image = z
  .object({
    quantity: z.string().regex(/^\d+\.\d{3}$/),
    totalValue: z.string().regex(/^\d+\.\d{2}$/),
    costMemory: z.string().regex(/^\d+\.\d{7}$/),
  })
  .strict();
const stockImage = z
  .object({
    companyId: id,
    receiptId: id,
    locationId: id,
    stockItemId: id,
    movementId: id,
    receivedQuantity: z.string(),
    receivedValue: z.string(),
    existedBefore: z.boolean(),
    before: image,
    after: image,
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
const receiptEvent = z.object({
  tradeId: id,
  destinationCompanyId: id,
  canonicalContainerId: id,
  locationId: id,
  voucherId: id.nullable(),
  accountingBasis: z.enum(["git", "historical-periodic"]),
  landedCost: z.string(),
  localChargeTotal: z.string(),
  localChargeVoucherId: id.nullable(),
  localCharges: z.unknown().optional(),
  stockEvidenceVersion: z.literal("linked-receipt-stock-v1"),
  stockEvidence: z.array(stockImage).min(1).max(3000),
});

export type LinkedReceiptStockImage = z.infer<typeof stockImage>;
type Receipt = typeof intercompanyDestinationReceipts.$inferSelect;
type ReceiptItem = typeof intercompanyDestinationReceiptItems.$inferSelect;
type Movement = typeof canonicalStockMovements.$inferSelect;
type Inventory = typeof inventory.$inferSelect;
const equal = (a: string, b: string) => new MoneyDecimal(a).eq(b);

/** No inference from current average cost. The original received quantity,
 * original value, and all stock identities must match the receipt audit. */
export function assertReceiptStockImage(
  receipt: Pick<Receipt, "id" | "destinationCompanyId" | "locationId" | "tradeId">,
  item: ReceiptItem,
  evidence: LinkedReceiptStockImage,
  movement: Movement,
  current: Pick<Inventory, "companyId" | "locationId" | "stockItemId" | "quantity" | "totalValue" | "averageRate">
) {
  const rebuilt = linkedReceiptStockEvidence({
    companyId: evidence.companyId,
    receiptId: evidence.receiptId,
    locationId: evidence.locationId,
    stockItemId: evidence.stockItemId,
    movementId: evidence.movementId,
    receivedQuantity: evidence.receivedQuantity,
    receivedValue: evidence.receivedValue,
    image: { before: evidence.before, after: evidence.after, existedBefore: evidence.existedBefore },
  });
  const verifyDigest = () => {
    if (
      rebuilt.digest !== evidence.digest ||
      evidence.companyId !== receipt.destinationCompanyId ||
      evidence.receiptId !== receipt.id ||
      evidence.locationId !== receipt.locationId ||
      evidence.stockItemId !== item.stockItemId ||
      item.receiptId !== receipt.id ||
      evidence.movementId !== item.canonicalMovementId ||
      !equal(item.quantity, evidence.receivedQuantity) ||
      !equal(item.landedValue, evidence.receivedValue) ||
      !equal(item.valueMoved, evidence.receivedValue)
    ) {
      throw new Error("Receipt stock before/after evidence does not match the original received line");
    }
    if (getMovementEvidence(movement, evidence, receipt)) {
      throw new Error("Original canonical receipt movement does not reconcile");
    }
  };
  verifyDigest();
  if (
    current.companyId !== evidence.companyId ||
    current.locationId !== evidence.locationId ||
    current.stockItemId !== evidence.stockItemId ||
    !equal(current.quantity, evidence.after.quantity) ||
    !equal(current.totalValue, evidence.after.totalValue) ||
    !equal(current.averageRate, evidence.after.costMemory)
  ) {
    throw new Error("Current stock no longer matches the original receipt post-image");
  }
}

function verifyEvent(data: TradeData, receipt: Receipt, payload: unknown) {
  const evidence = receiptEvent.parse(payload);
  if (
    evidence.tradeId !== data.trade.id ||
    evidence.destinationCompanyId !== receipt.destinationCompanyId ||
    evidence.canonicalContainerId !== data.physical.id ||
    evidence.locationId !== receipt.locationId ||
    evidence.voucherId !== receipt.receiptVoucherId ||
    evidence.accountingBasis !== receipt.accountingBasis ||
    evidence.localChargeVoucherId !== receipt.localChargeVoucherId ||
    !equal(evidence.landedCost, receipt.landedCost) ||
    !equal(evidence.localChargeTotal, receipt.localChargeTotal)
  ) {
    throw new Error("Receipt header does not match its immutable stock event");
  }
  return evidence;
}

/** Conservative initial scope: untouched receipts only. A later movement,
 * legacy stock write, or mismatched original image holds all lifecycle writes.
 * Caller owns the source advisory lock and serializable transaction. */
export async function verifyPristineLinkedReceiptStockTx(tx: DbTransaction, data: TradeData) {
  const receipt = data.received;
  if (
    !receipt ||
    receipt.destinationCompanyId !== data.trade.destinationCompanyId ||
    receipt.relationshipId !== data.trade.relationshipId ||
    !data.policy.tradeEnabled
  )
    throw new Error("Current active linked destination receipt required");
  await assertTransactionCompanyScope(tx, receipt.destinationCompanyId);
  const [event] = await tx
    .select()
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, "ic-destination-stock-received:" + receipt.id),
        eq(intercompanyAuditEvents.eventType, "intercompany-destination-stock-received"),
        eq(intercompanyAuditEvents.sourceCompanyId, data.trade.sourceCompanyId),
        eq(intercompanyAuditEvents.relationshipId, data.trade.relationshipId)
      )
    )
    .limit(1);
  if (!event) throw new Error("Original linked receipt stock audit is missing");
  const evidence = verifyEvent(data, receipt, event.payload);
  const items = await tx
    .select()
    .from(intercompanyDestinationReceiptItems)
    .where(eq(intercompanyDestinationReceiptItems.receiptId, receipt.id))
    .orderBy(intercompanyDestinationReceiptItems.stockItemId)
    .for("update");
  const indexImages = () => {
    const images = new Map(evidence.stockEvidence.map((row) => [row.stockItemId, row]));
    if (
      !items.length ||
      items.length !== evidence.stockEvidence.length ||
      images.size !== items.length ||
      new Set(items.map((row) => row.stockItemId)).size !== items.length ||
      new Set(evidence.stockEvidence.map((row) => row.movementId)).size !== items.length
    )
      throw new Error("Receipt stock evidence is missing or duplicated");
    return images;
  };
  const images = indexImages();
  const live = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, receipt.destinationCompanyId),
        eq(inventory.locationId, receipt.locationId),
        inArray(
          inventory.stockItemId,
          items.map((row) => row.stockItemId)
        )
      )
    )
    .orderBy(inventory.stockItemId)
    .for("update");
  const balances = new Map(live.map((row) => [row.stockItemId, row]));
  for (const item of items) {
    const proof = images.get(item.stockItemId),
      current = balances.get(item.stockItemId);
    if (!proof || !current) throw new Error("Receipt stock is no longer available");
    const [movement] = await tx
      .select()
      .from(canonicalStockMovements)
      .where(eq(canonicalStockMovements.id, proof.movementId))
      .for("update");
    if (!movement) throw new Error("Original canonical receipt stock movement is missing");
    assertReceiptStockImage(receipt, item, proof, movement, current);
    const result = await tx.execute<{ changed: boolean }>(sql`
      SELECT EXISTS (
        SELECT 1 FROM canonical_stock_movements m
        WHERE m.company_id=${receipt.destinationCompanyId} AND m.location_id=${receipt.locationId}
          AND m.stock_item_id=${item.stockItemId} AND m.id>${proof.movementId}
        UNION ALL
        SELECT 1 FROM inventory i JOIN intercompany_destination_receipts r ON r.id=${receipt.id}
        WHERE i.id=${current.id} AND i.last_updated>r.created_at
      ) AS changed`);
    if (result.rows[0]?.changed !== false)
      throw new Error("Stock has subsequent use or a legacy inventory change; review before correcting the receipt");
  }
  return { receipt, items, images, localCharges: evidence.localCharges };
}

function getMovementEvidence(
  movement: Movement,
  evidence: LinkedReceiptStockImage,
  receipt: Pick<Receipt, "id" | "destinationCompanyId" | "locationId" | "tradeId">
) {
  return (
    movement.id !== evidence.movementId ||
    movement.companyId !== evidence.companyId ||
    movement.locationId !== evidence.locationId ||
    movement.stockItemId !== evidence.stockItemId ||
    movement.movementKind !== "receipt" ||
    movement.sourceType !== "intercompany-destination-receipt" ||
    movement.sourceId !== String(receipt.tradeId) ||
    movement.reversalOfMovementId !== null ||
    !equal(movement.quantityDelta, evidence.receivedQuantity) ||
    !new MoneyDecimal(movement.unitCost).times(movement.quantityDelta).toDecimalPlaces(2).eq(evidence.receivedValue)
  );
}
