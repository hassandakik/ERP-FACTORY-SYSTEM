import { and, eq, inArray } from "drizzle-orm";
import { inventory, inventoryNegativeLayers } from "@shared/schema";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../db";
import { reverseInventoryByExactValue } from "../../inventoryHelperHelpers";
import { createDatabaseStockMovementAdapter, toMovementRecord } from "../inventory/databaseStockMovementAdapter";
import { canonicalStockMovements } from "../inventory/canonicalStockMovementTables";
import { setInventoryCostMemoryTx } from "../inventory/inventory-balance-writes/inventoryRowWrites";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { buildExactStockMovementReversal } from "../inventory/stockMovementReversal";
import { cents, requireCostEqual } from "./payment-core/tradeRevisionMath";
import { toMoney } from "../../lib/money";
import type { Diagnostic } from "./partialReturnReplayQualification";

export type Article = Diagnostic["stock"][number];
export type Movement = Article["movements"][number];
export type AmendmentStockContext = {
  amendmentId: number;
  actorUserId: string;
  companyId: number;
  locationId: number;
  diagnostic: Diagnostic;
  closedPairBalance?: string;
};
export function refuseStock(message: string): never {
  throw Error(message);
}
export function exactQty(actual: string | number, expected: string | number) {
  if (!toMoney(actual).eq(toMoney(expected))) refuseStock("AMENDMENT_QUANTITY_CHANGED");
}
export async function lockBalance(tx: DbTransaction, ctx: AmendmentStockContext, itemId: number) {
  const [row] = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, ctx.companyId),
        eq(inventory.locationId, ctx.locationId),
        eq(inventory.stockItemId, itemId)
      )
    )
    .for("update");
  return defined(row, "amendment inventory");
}
export function assertBalance(
  row: typeof inventory.$inferSelect,
  expected: { quantity: string; value: string; rate?: string }
) {
  exactQty(row.quantity, expected.quantity);
  requireCostEqual("Amendment inventory value", cents(row.totalValue), cents(expected.value));
  if (expected.rate !== undefined && !toMoney(row.averageRate).eq(expected.rate))
    refuseStock("AMENDMENT_COST_MEMORY_CHANGED");
}
async function lockCurrent(tx: DbTransaction, ctx: AmendmentStockContext, article: Article) {
  const current = defined(article.current, "reviewed current inventory");
  const row = await lockBalance(tx, ctx, article.item.stockItemId);
  assertBalance(row, { quantity: current.quantity, value: current.totalValue, rate: current.averageRate });
  if (row.lastUpdated.toISOString() !== new Date(current.lastUpdated).toISOString())
    refuseStock("AMENDMENT_INVENTORY_TIMESTAMP_CHANGED");
}
export async function lockAllStock(tx: DbTransaction, ctx: AmendmentStockContext) {
  const sorted = [...ctx.diagnostic.stock].sort((a, b) => a.item.stockItemId - b.item.stockItemId);
  for (const article of sorted) await lockCurrent(tx, ctx, article);
  await assertAmendmentNoNegativeLayers(tx, ctx, sorted);
  return sorted;
}
export async function assertAmendmentNoNegativeLayers(
  tx: DbTransaction,
  ctx: Pick<AmendmentStockContext, "companyId" | "locationId">,
  articles: Article[]
) {
  const layers = await tx
    .select({ id: inventoryNegativeLayers.id })
    .from(inventoryNegativeLayers)
    .where(
      and(
        eq(inventoryNegativeLayers.companyId, ctx.companyId),
        eq(inventoryNegativeLayers.locationId, ctx.locationId),
        inArray(
          inventoryNegativeLayers.stockItemId,
          articles.map((row) => row.item.stockItemId)
        )
      )
    )
    .limit(1);
  if (layers.length) refuseStock("AMENDMENT_NEGATIVE_LAYER_REPLAY_REQUIRED");
}
function originalMovementValue(ctx: AmendmentStockContext, article: Article, movement: Movement) {
  if (movement.id === article.item.canonicalMovementId) return cents(article.item.valueMoved);
  if (movement.sourceType === "linked-receipt-partial-return") {
    return ctx.diagnostic.partial.rows
      .filter((row) => row.receiptItemId === article.item.id)
      .reduce((total, row) => total.minus(row.inventoryRelief), cents(0));
  }
  const rows = ctx.diagnostic.financial.sales.filter(
    (row) => row.voucherId === Number(movement.sourceId) && row.stockItemId === article.item.stockItemId
  );
  if (rows.length !== 1) refuseStock("AMENDMENT_SALE_LINE_AMBIGUOUS");
  return cents(defined(rows[0].valueMoved, "sale value moved")).negated();
}
export function originalMovements(article: Article) {
  const start = article.movements.findIndex((row) => row.id === article.item.canonicalMovementId);
  if (start < 0) refuseStock("AMENDMENT_RECEIPT_MOVEMENT_MISSING");
  return article.movements.slice(start);
}
async function lockOriginal(tx: DbTransaction, ctx: AmendmentStockContext, article: Article, movement: Movement) {
  const [original] = await tx
    .select()
    .from(canonicalStockMovements)
    .where(and(eq(canonicalStockMovements.id, movement.id), eq(canonicalStockMovements.companyId, ctx.companyId)))
    .for("update");
  const row = defined(original, "original amendment movement");
  if (
    row.stockItemId !== article.item.stockItemId ||
    row.locationId !== ctx.locationId ||
    row.reversalOfMovementId !== null
  )
    refuseStock("AMENDMENT_ORIGINAL_MOVEMENT_CHANGED");
  exactQty(row.quantityDelta, movement.quantityDelta);
  return row;
}
async function verifyPairBalance(tx: DbTransaction, ctx: AmendmentStockContext, article: Article, added: string) {
  const expected = defined(ctx.closedPairBalance, "original journal balance");
  const balances = await createDatabaseStockMovementAdapter().lockBalances({
    tx,
    companyId: ctx.companyId,
    stockItemId: article.item.stockItemId,
    locationIds: [ctx.locationId],
  });
  exactQty(balances[ctx.locationId], toMoney(expected).plus(added).toFixed());
}

async function verifyPairedReceiptInverse(tx: DbTransaction, ctx: AmendmentStockContext, article: Article) {
  const [receipt, returned, extra] = originalMovements(article);
  if (extra || !returned || returned.sourceType !== "linked-receipt-partial-return" ||
      returned.sourceId !== String(ctx.amendmentId) || receipt.movementKind !== "receipt")
    refuseStock("AMENDMENT_ORIGINAL_MOVEMENT_CHANGED");
  exactQty(receipt.quantityDelta, toMoney(returned.quantityDelta).negated().toFixed());
  await verifyPairBalance(tx, ctx, article, receipt.quantityDelta);
  const locked = await lockBalance(tx, ctx, article.item.stockItemId);
  assertBalance(locked, { quantity: article.image.after.quantity, value: article.image.after.totalValue });
  if (toMoney(locked.quantity).lt(receipt.quantityDelta)) refuseStock("AMENDMENT_NEGATIVE_STOCK");
}

async function reverseOne(tx: DbTransaction, ctx: AmendmentStockContext, article: Article, movement: Movement) {
  const row = await lockOriginal(tx, ctx, article, movement);
  const request = buildExactStockMovementReversal({
    original: toMovementRecord(row),
    occurredAt: row.occurredAt.toISOString(),
    source: {
      sourceType: "ic-receipt-amendment-inverse",
      sourceId: String(ctx.amendmentId),
      idempotencyKey: `ic-receipt-amendment:${ctx.amendmentId}:inverse:${row.id}`,
    },
    actor: { userId: ctx.actorUserId, reason: "Audited linked receipt historical replay" },
  });
  // The return inverse has already put the exact stock back. Like ordinary
  // offload reversal, account for a legacy journal without an opening entry.
  // Require equal locked balances around the pair and the signed physical image.
  if (ctx.closedPairBalance !== undefined && row.id === article.item.canonicalMovementId) {
    await verifyPairedReceiptInverse(tx, ctx, article);
    request.allowNegativeStock = true;
  }
  const posted = await postStockMovementTx(tx, request, createDatabaseStockMovementAdapter());
  if (posted.idempotent || posted.movements.length !== 1) refuseStock("AMENDMENT_DUPLICATE_INVERSE");
  const value = originalMovementValue(ctx, article, movement);
  const result = defined(
    await reverseInventoryByExactValue(
      tx,
      ctx.locationId,
      row.stockItemId,
      Number(row.quantityDelta),
      value,
      ctx.companyId
    ),
    "amendment exact reversal"
  );
  requireCostEqual("Amendment inverse", cents(result.valueDelta), value.negated());
  if (result.newQuantity < 0 || result.newTotalValue < 0) refuseStock("AMENDMENT_NEGATIVE_STOCK");
  return posted.movements[0].id;
}
export async function inverseArticleTx(tx: DbTransaction, ctx: AmendmentStockContext, article: Article) {
  const inverses = [];
  if (ctx.closedPairBalance !== undefined) await verifyPairBalance(tx, ctx, article, "0");
  for (const movement of originalMovements(article).reverse())
    inverses.push(await reverseOne(tx, ctx, article, movement));
  if (ctx.closedPairBalance !== undefined) await verifyPairBalance(tx, ctx, article, "0");
  const before = article.image.before;
  const row = await lockBalance(tx, ctx, article.item.stockItemId);
  assertBalance(row, { quantity: before.quantity, value: before.totalValue });
  // Exact inverse restores quantity/value; signed original image proves cost memory.
  const restored = await setInventoryCostMemoryTx(
    tx,
    { companyId: ctx.companyId, locationId: ctx.locationId, stockItemId: article.item.stockItemId },
    row,
    before.costMemory
  );
  if (!restored) refuseStock("AMENDMENT_COST_MEMORY_CHANGED");
  return inverses;
}
