import { and, asc, eq, gte, inArray } from "drizzle-orm";
import {
  intercompanyAuditEvents,
  intercompanyDestinationReceiptItems,
  inventory,
  inventoryValueMovements,
} from "@shared/schema";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../db";
import { canonicalStockMovements } from "../inventory/canonicalStockMovementTables";
import { assertReceiptStockImage, type LinkedReceiptStockImage } from "./verifyLinkedReceiptStock";
import type { TradeData } from "./tradeSyncLoadTradeTx";

const limit = 1000;
type Receipt = NonNullable<TradeData["received"]>;

async function readReceiptAudit(tx: DbTransaction, data: TradeData, receipt: Receipt) {
  const rows = await tx
    .select({ payload: intercompanyAuditEvents.payload })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, "ic-destination-stock-received:" + receipt.id),
        eq(intercompanyAuditEvents.relationshipId, data.trade.relationshipId),
        eq(intercompanyAuditEvents.sourceCompanyId, data.trade.sourceCompanyId),
        eq(intercompanyAuditEvents.eventType, "intercompany-destination-stock-received")
      )
    )
    .limit(2);
  if (rows.length !== 1) throw new Error("RECEIPT_AUDIT_MISSING_OR_AMBIGUOUS");
  const payload = rows[0].payload as { stockEvidence?: LinkedReceiptStockImage[] };
  if (!Array.isArray(payload.stockEvidence)) throw new Error("RECEIPT_STOCK_EVIDENCE_MISSING");
  return payload.stockEvidence;
}

async function readCanonicalMovements(tx: DbTransaction, receipt: Receipt, items: number[]) {
  const rows = await tx
    .select()
    .from(canonicalStockMovements)
    .where(
      and(
        eq(canonicalStockMovements.companyId, receipt.destinationCompanyId),
        eq(canonicalStockMovements.locationId, receipt.locationId),
        inArray(canonicalStockMovements.stockItemId, items),
        gte(canonicalStockMovements.occurredAt, new Date(receipt.postingDate + "T00:00:00Z"))
      )
    )
    .orderBy(asc(canonicalStockMovements.occurredAt), asc(canonicalStockMovements.id))
    .limit(limit + 1);
  if (rows.length > limit) throw new Error("REPLAY_MOVEMENT_LIMIT_EXCEEDED");
  return rows;
}
async function readExactValueMovements(tx: DbTransaction, receipt: Receipt, items: number[]) {
  const rows = await tx
    .select({
      id: inventoryValueMovements.id,
      stockItemId: inventoryValueMovements.stockItemId,
      sourceType: inventoryValueMovements.sourceType,
      sourceId: inventoryValueMovements.sourceId,
      movementDate: inventoryValueMovements.movementDate,
      quantityDelta: inventoryValueMovements.quantityDelta,
      valueDelta: inventoryValueMovements.valueDelta,
      createdAt: inventoryValueMovements.createdAt,
    })
    .from(inventoryValueMovements)
    .where(
      and(
        eq(inventoryValueMovements.companyId, receipt.destinationCompanyId),
        eq(inventoryValueMovements.locationId, receipt.locationId),
        inArray(inventoryValueMovements.stockItemId, items),
        gte(inventoryValueMovements.movementDate, receipt.postingDate)
      )
    )
    .orderBy(asc(inventoryValueMovements.id))
    .limit(limit + 1);
  if (rows.length > limit) throw new Error("REPLAY_VALUE_MOVEMENT_LIMIT_EXCEEDED");
  return rows;
}
async function readInventory(tx: DbTransaction, receipt: Receipt, items: number[]) {
  return tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, receipt.destinationCompanyId),
        eq(inventory.locationId, receipt.locationId),
        inArray(inventory.stockItemId, items)
      )
    );
}

export async function readPartialReturnStockEvidence(tx: DbTransaction, data: TradeData) {
  const receipt = defined(data.received, "active receipt");
  const items = await tx
    .select()
    .from(intercompanyDestinationReceiptItems)
    .where(eq(intercompanyDestinationReceiptItems.receiptId, receipt.id))
    .limit(301);
  if (!items.length || items.length > 300) throw new Error("RECEIPT_ARTICLE_LIMIT_EXCEEDED");
  const stockIds = items.map((item) => item.stockItemId);
  const [images, movements, values, current] = await Promise.all([
    readReceiptAudit(tx, data, receipt),
    readCanonicalMovements(tx, receipt, stockIds),
    readExactValueMovements(tx, receipt, stockIds),
    readInventory(tx, receipt, stockIds),
  ]);
  if (images.length !== items.length || new Set(images.map((image) => image.stockItemId)).size !== items.length)
    throw new Error("RECEIPT_STOCK_EVIDENCE_AMBIGUOUS");
  return items.map((item) => projectArticle(receipt, item, { images, movements, values, current }));
}

type ArticleEvidence = {
  images: Awaited<ReturnType<typeof readReceiptAudit>>;
  movements: Awaited<ReturnType<typeof readCanonicalMovements>>;
  values: Awaited<ReturnType<typeof readExactValueMovements>>;
  current: Awaited<ReturnType<typeof readInventory>>;
};
type ReceiptItem = typeof intercompanyDestinationReceiptItems.$inferSelect;
type Movement = ArticleEvidence["movements"][number];
function projectMovement({
  id,
  quantityDelta,
  unitCost,
  movementKind,
  sourceType,
  sourceId,
  reversalOfMovementId,
  occurredAt,
  createdAt,
}: Movement) {
  return {
    id,
    quantityDelta,
    unitCost,
    movementKind,
    sourceType,
    sourceId,
    reversalOfMovementId,
    occurredAt,
    createdAt,
  };
}
function projectArticle(receipt: Receipt, item: ReceiptItem, { images, movements, values, current }: ArticleEvidence) {
  const image = defined(
    images.find((row) => row.stockItemId === item.stockItemId),
    "receipt image"
  );
  const movement = defined(
    movements.find((row) => row.id === item.canonicalMovementId),
    "canonical receipt movement"
  );
  // Reproduce the signed original receipt image, then return current balance separately.
  assertReceiptStockImage(receipt, item, image, movement, {
    companyId: receipt.destinationCompanyId,
    locationId: receipt.locationId,
    stockItemId: item.stockItemId,
    quantity: image.after.quantity,
    totalValue: image.after.totalValue,
    averageRate: image.after.costMemory,
  });
  const balance = current.find((row) => row.stockItemId === item.stockItemId);
  return {
    item,
    image,
    current: balance
      ? {
          quantity: balance.quantity,
          totalValue: balance.totalValue,
          averageRate: balance.averageRate,
          lastUpdated: balance.lastUpdated,
        }
      : null,
    movements: movements.filter((row) => row.stockItemId === item.stockItemId).map(projectMovement),
    values: values.filter((row) => row.stockItemId === item.stockItemId),
  };
}
