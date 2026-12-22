import type { Decimal } from "decimal.js";
import type { Request } from "express";

export function currentUser(req: Request) {
  return req.session.userId == null ? null : String(req.session.userId);
}

export function shouldAllocate(canonicalBatchKey: string | null, qty: number): canonicalBatchKey is string {
  return !!canonicalBatchKey && qty > 0;
}

export function addQuantity(inventoryAdjMap: Map<number, { qty: number }>, erpStockItemId: number) {
  const prev = inventoryAdjMap.get(erpStockItemId) ?? { qty: 0 };
  inventoryAdjMap.set(erpStockItemId, { qty: prev.qty + 1 });
}

export function optionalGroup(stockGroupId: number | null) {
  return stockGroupId ? { stockGroupId } : {};
}

export function shouldSetGroup(stockGroupId: number | null, existing: { id: number; stockGroupId: number | null }) {
  return stockGroupId && !existing.stockGroupId;
}

export function rememberGroup(stockGroupId: number, stockGroupCache: Map<string, number>, cacheKey: string) {
  if (stockGroupId) stockGroupCache.set(cacheKey, stockGroupId);
}

export function resolveGroupCode(catId: number, catName: string) {
  const groupCode = catId
    ? `FCAT-${catId}`
    : "F-" +
      catName
        .replace(/[^A-Z0-9]/gi, "")
        .substring(0, 10)
        .toUpperCase();
  return groupCode;
}

export function groupCacheKey(catId: number, catName: string, stockGroupCache: Map<string, number>) {
  const cacheKey = String(catId || catName);
  const cached = stockGroupCache.get(cacheKey);
  return { cacheKey, cached };
}

export function verifyWeight(totalWeight: Decimal, mixRemaining: Decimal) {
  if (totalWeight.gt(mixRemaining.plus(0.001))) {
    throw new Error(
      `Not enough mix batch remaining. Need ${totalWeight.toFixed(3)} kg but only ${mixRemaining.toFixed(3)} kg available`
    );
  }
}
