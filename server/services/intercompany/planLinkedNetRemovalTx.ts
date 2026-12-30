import { and, eq, inArray, sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { sumMoney, toMoney } from "../../lib/money";
import { canonicalStockMovements as journal } from "../inventory/canonicalStockMovementTables";
import type { Diagnostic } from "./partialReturnReplayQualification";
import { originalMovements, type Article } from "./partialReturnStockInverseTx";

function reject(code: string): never {
  throw new Error(code);
}

// A return is already out of stock. Only the unreturned part may leave again.
// Retain later sales when calculating the position between reversal and reoffload.
function remainingQuantity(diagnostic: Diagnostic, article: Article) {
  const itemId = article.item.stockItemId;
  const returned = diagnostic.partial.rows.filter((row) => row.receiptItemId === article.item.id);
  if (returned.some((row) => row.stockItemId !== itemId)) reject("AMENDMENT_RETURN_ITEM_MISMATCH");
  const net = toMoney(article.item.quantity).minus(sumMoney(returned.map((row) => row.quantity)));
  const replacement = diagnostic.plan.amended.find((row) => row.stockItemId === itemId);
  if (net.lt(0) || !net.eq(replacement?.quantity ?? "0")) reject("AMENDMENT_NET_QUANTITY_MISMATCH");
  return net;
}

function isClosedPair(movements: Article["movements"]) {
  if (movements.length !== 2 || movements[1].sourceType !== "linked-receipt-partial-return") return false;
  return toMoney(movements[0].quantityDelta).eq(toMoney(movements[1].quantityDelta).negated());
}

function verifyInverseSequence(movements: Article["movements"], start: string, expected: string) {
  let running = toMoney(start);
  for (const movement of movements.slice().reverse()) {
    running = running.minus(movement.quantityDelta);
    if (running.lt(0)) reject("AMENDMENT_CANONICAL_INVERSE_SHORTAGE");
  }
  if (!running.eq(expected)) reject("AMENDMENT_CANONICAL_BALANCE_MISMATCH");
}

function planArticle(diagnostic: Diagnostic, article: Article, canonical: string) {
  const current = article.current;
  if (!current) reject("AMENDMENT_INVENTORY_MISSING");
  const itemId = article.item.stockItemId;
  const net = remainingQuantity(diagnostic, article);
  const balance = toMoney(canonical);
  const movements = originalMovements(article);
  const sales = movements.filter((row) => row.sourceType === "pos-sale");
  const afterRemoval = toMoney(current.quantity).minus(net);
  const opening = afterRemoval.minus(sumMoney(sales.map((row) => row.quantityDelta)));
  if (!opening.eq(article.image.before.quantity)) reject("AMENDMENT_OPENING_QUANTITY_MISMATCH");
  // A fully returned pair has no stock effect. Its locked inverses must finish
  // at exactly the journal balance that existed before the original receipt.
  const closedPair = balance.lt(0) && net.isZero() && isClosedPair(movements);
  verifyInverseSequence(movements, closedPair ? current.quantity : canonical, opening.toFixed());
  return {
    closedPairBalance: closedPair ? canonical : undefined,
    stockItemId: itemId,
    netQuantity: net.toFixed(3),
    quantityAfterRemoval: afterRemoval.toFixed(3),
    saleMovementIds: sales.map((sale) => sale.id),
  };
}

export async function planLinkedNetRemovalTx(tx: DbTransaction, diagnostic: Diagnostic) {
  const companyId = diagnostic.companyIds[1];
  const locationId = diagnostic.stock[0]?.image.locationId;
  if (!companyId || !locationId || diagnostic.stock.some((row) => row.image.locationId !== locationId))
    reject("AMENDMENT_STOCK_SCOPE_MISMATCH");
  const ids = diagnostic.stock.map((row) => row.item.stockItemId);
  if (new Set(ids).size !== ids.length) reject("AMENDMENT_DUPLICATE_STOCK_ITEM");
  const balances = await tx
    .select({ item: journal.stockItemId, quantity: sql<string>`sum(${journal.quantityDelta})::text` })
    .from(journal)
    .where(and(eq(journal.companyId, companyId), eq(journal.locationId, locationId), inArray(journal.stockItemId, ids)))
    .groupBy(journal.stockItemId);
  const quantities = new Map(balances.map((row) => [row.item, row.quantity]));
  return diagnostic.stock.map((article) => {
    const quantity = quantities.get(article.item.stockItemId);
    if (quantity === undefined) reject("AMENDMENT_CANONICAL_BALANCE_MISSING");
    return planArticle(diagnostic, article, quantity);
  });
}
