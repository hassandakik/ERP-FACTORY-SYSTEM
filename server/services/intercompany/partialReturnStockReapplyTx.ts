import { and, eq } from "drizzle-orm";
import { inventoryValueMovements, salesItems, vouchers } from "@shared/schema";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../db";
import { adjustInventory } from "../../inventoryHelper";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { cents, requireCostEqual } from "./payment-core/tradeRevisionMath";
import { toMoney } from "../../lib/money";
import type { qualifyPartialReturnReplay } from "./partialReturnReplayQualification";
import {
  refuseStock,
  exactQty,
  originalMovements,
  type AmendmentStockContext,
  type Article,
} from "./partialReturnStockInverseTx";

type Proposal = ReturnType<typeof qualifyPartialReturnReplay>["proposals"][number];
async function writeDatedValue(
  tx: DbTransaction,
  ctx: AmendmentStockContext,
  article: Article,
  movement: { day: string; type: string; quantity: string; value: string }
) {
  await tx.insert(inventoryValueMovements).values({
    companyId: ctx.companyId,
    locationId: ctx.locationId,
    stockItemId: article.item.stockItemId,
    sourceType: movement.type,
    sourceId: String(ctx.amendmentId),
    sourceNumber: "Linked receipt amendment " + ctx.diagnostic.receiptId,
    movementDate: movement.day,
    quantityDelta: movement.quantity,
    valueDelta: movement.value,
  });
}
export async function replayReceipt(tx: DbTransaction, ctx: AmendmentStockContext, article: Article) {
  const next = ctx.diagnostic.plan.amended.find((row) => row.stockItemId === article.item.stockItemId);
  if (!next) return null;
  const qty = toMoney(next.quantity);
  const result = await adjustInventory(
    tx,
    ctx.locationId,
    article.item.stockItemId,
    qty.toNumber(),
    ctx.companyId,
    undefined,
    "Linked receipt amendment",
    ctx.amendmentId,
    { incomingValue: next.value }
  );
  requireCostEqual("Amended receipt", cents(result.valueDelta), cents(next.value));
  if (result.settledQuantity !== 0) refuseStock("AMENDMENT_SHORTAGE_SETTLEMENT");
  const occurredAt = new Date(originalMovements(article)[0].occurredAt).toISOString();
  const posted = await postStockMovementTx(
    tx,
    {
      companyId: ctx.companyId,
      stockItemId: article.item.stockItemId,
      kind: "receipt",
      quantity: next.quantity,
      unitCost: cents(next.value).div(qty).toFixed(6),
      toLocationId: ctx.locationId,
      occurredAt,
      source: {
        sourceType: "ic-receipt-amendment-receipt",
        sourceId: String(ctx.amendmentId),
        idempotencyKey: `ic-receipt-amendment:${ctx.amendmentId}:receipt:${article.item.stockItemId}`,
      },
      actor: { userId: ctx.actorUserId, reason: "Audited amended receipt" },
    },
    createDatabaseStockMovementAdapter()
  );
  if (posted.idempotent || posted.movements.length !== 1) refuseStock("AMENDMENT_DUPLICATE_RECEIPT");
  await writeDatedValue(tx, ctx, article, {
    day: ctx.diagnostic.originalPostingDate,
    type: "ic-receipt-amendment-receipt",
    quantity: next.quantity,
    value: next.value,
  });
  return posted.movements[0].id;
}
async function lockSale(tx: DbTransaction, ctx: AmendmentStockContext, change: Proposal["changes"][number]) {
  const original = defined(
    ctx.diagnostic.financial.sales.find((row) => row.id === change.saleLineId),
    "reviewed sale line"
  );
  const [sale] = await tx
    .select()
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(and(eq(salesItems.id, original.id), eq(vouchers.companyId, ctx.companyId)))
    .for("update");
  const locked = defined(sale, "amendment sale line").sales_items;
  exactQty(locked.quantity, original.quantity);
  requireCostEqual("Original sale cost", cents(locked.totalCost), cents(change.oldCost));
  requireCostEqual("Original sale relief", cents(defined(locked.valueMoved, "sale relief")), cents(change.oldCost));
  requireCostEqual("Original sale revenue", cents(locked.totalSales), cents(change.revenue));
  return original;
}
export async function replaySale(
  tx: DbTransaction,
  ctx: AmendmentStockContext,
  article: Article,
  change: Proposal["changes"][number]
) {
  const original = await lockSale(tx, ctx, change);
  const result = await adjustInventory(
    tx,
    ctx.locationId,
    article.item.stockItemId,
    -toMoney(original.quantity).toNumber(),
    ctx.companyId,
    undefined,
    "Linked receipt amendment sale",
    original.voucherId
  );
  requireCostEqual("Amended sale relief", cents(result.valueDelta).negated(), cents(change.newCost));
  if (result.newQuantity < 0) refuseStock("AMENDMENT_NEGATIVE_STOCK");
  const movement = defined(
    article.movements.find((row) => row.id === change.movementId),
    "reviewed sale movement"
  );
  const posted = await postStockMovementTx(
    tx,
    {
      companyId: ctx.companyId,
      stockItemId: article.item.stockItemId,
      kind: "issue",
      quantity: original.quantity,
      unitCost: cents(change.newCost).div(original.quantity).toFixed(6),
      fromLocationId: ctx.locationId,
      occurredAt: new Date(movement.occurredAt).toISOString(),
      source: {
        sourceType: "pos-sale",
        sourceId: String(original.voucherId),
        idempotencyKey: `ic-receipt-amendment:${ctx.amendmentId}:sale:${change.saleLineId}`,
      },
      // POS canonical journal allows incomplete opening streams. Actual locked inventory above must never be negative.
      allowNegativeStock: true,
      actor: { userId: ctx.actorUserId, reason: "Audited historical cost-only POS replay" },
    },
    createDatabaseStockMovementAdapter()
  );
  if (posted.idempotent || posted.movements.length !== 1) refuseStock("AMENDMENT_DUPLICATE_SALE");
  await tx
    .update(salesItems)
    .set({
      costPrice: cents(cents(change.newCost).div(original.quantity)).toFixed(2),
      totalCost: change.newCost,
      valueMoved: change.newCost,
      profit: change.newProfit,
    })
    .where(eq(salesItems.id, original.id));
  return posted.movements[0].id;
}
export async function compensateDatedReceiptAndReturns(
  tx: DbTransaction,
  ctx: AmendmentStockContext,
  article: Article
) {
  const original = article.values.filter(
    (row) => row.sourceType === "intercompany-receipt-settlement" && row.sourceId === String(ctx.diagnostic.receiptId)
  );
  if (original.length > 1) refuseStock("AMENDMENT_DATED_ORIGINAL_AMBIGUOUS");
  if (original.length === 1) {
    const [row] = original;
    exactQty(defined(row.quantityDelta, "dated receipt quantity"), article.item.quantity);
    requireCostEqual("Original dated receipt", cents(row.valueDelta), cents(article.item.valueMoved));
    if (row.movementDate !== ctx.diagnostic.originalPostingDate) refuseStock("AMENDMENT_DATED_ORIGINAL_DATE");
    await writeDatedValue(tx, ctx, article, {
      day: row.movementDate,
      type: "ic-receipt-amendment-receipt-inverse",
      quantity: toMoney(row.quantityDelta).negated().toFixed(3),
      value: cents(row.valueDelta).negated().toFixed(2),
    });
  }
  const returns = ctx.diagnostic.partial.rows.filter((row) => row.receiptItemId === article.item.id);
  for (const row of returns)
    await writeDatedValue(tx, ctx, article, {
      day: ctx.diagnostic.partial.postingDate,
      type: "ic-receipt-amendment-return-inverse",
      quantity: row.quantity,
      value: row.inventoryRelief,
    });
}
