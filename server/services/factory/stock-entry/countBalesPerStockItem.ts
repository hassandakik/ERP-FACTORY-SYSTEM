import { and, eq } from "drizzle-orm";
import { stockItems, type factoryBaleProducts } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { resolveFactoryStockGroup } from "../bales/resolveFactoryStockGroup";
import type { insertStockEntryBalesTx } from "./insertStockEntryBalesTx";
import {
  addQuantity,
  groupCacheKey,
  optionalGroup,
  rememberGroup,
  resolveGroupCode,
  shouldSetGroup,
} from "./stockEntryValues";

type Inserted = Awaited<ReturnType<typeof insertStockEntryBalesTx>>;
type Product = typeof factoryBaleProducts.$inferSelect;
type EntryContext = {
  tx: DbTransaction;
  companyId: number;
  stockGroupCache: Map<string, number>;
  stockItemCache: Map<string, number>;
};

/**
 * Bales received per ERP stock item, so inventory is adjusted once per item and not once per bale.
 * The ERP mirror of factory bales is quantity only (wave 11): the factory values its bales, so the
 * mirror receives at rate 0.
 */
export async function countBalesPerStockItem(
  tx: DbTransaction,
  companyId: number,
  bales: { productId: number | null }[],
  productMap: Inserted["productMap"],
  categoryMap: Inserted["categoryMap"]
) {
  const context: EntryContext = { tx, companyId, stockGroupCache: new Map(), stockItemCache: new Map() };
  const inventoryAdjMap = new Map<number, { qty: number }>();
  for (const bale of bales) {
    const product = productMap.get(bale.productId as number);
    const itemCode = product && (product.articleCode || product.code);
    if (!product || !itemCode) continue;
    const category = product.categoryId ? categoryMap.get(product.categoryId) : undefined;
    const stockGroupId = category ? await stockGroupOf(context, category) : null;
    addQuantity(inventoryAdjMap, await stockItemOf(context, product, itemCode, stockGroupId));
  }
  return inventoryAdjMap;
}

async function stockGroupOf(
  { tx, companyId, stockGroupCache }: EntryContext,
  { id, name }: { id: number; name: string }
): Promise<number> {
  const { cacheKey, cached } = groupCacheKey(id, name, stockGroupCache);
  if (cached) return cached;
  const stockGroupId = await resolveFactoryStockGroup(tx, companyId, name, () => resolveGroupCode(id, name));
  rememberGroup(stockGroupId, stockGroupCache, cacheKey);
  return stockGroupId;
}

/** The ERP stock item that mirrors a factory product, created on its first entry. */
async function stockItemOf(
  { tx, companyId, stockItemCache }: EntryContext,
  product: Product,
  itemCode: string,
  stockGroupId: number | null
): Promise<number> {
  const cached = stockItemCache.get(itemCode);
  if (cached) return cached;
  const [existing] = await tx
    .select({ id: stockItems.id, stockGroupId: stockItems.stockGroupId })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, itemCode)));
  if (existing && shouldSetGroup(stockGroupId, existing)) {
    await tx.update(stockItems).set({ stockGroupId }).where(eq(stockItems.id, existing.id));
  }
  const stockItemId = existing?.id ?? (await createStockItem(tx, companyId, product, itemCode, stockGroupId));
  stockItemCache.set(itemCode, stockItemId);
  return stockItemId;
}

async function createStockItem(
  tx: DbTransaction,
  companyId: number,
  product: Product,
  itemCode: string,
  stockGroupId: number | null
) {
  const [created] = await tx
    .insert(stockItems)
    .values({
      companyId,
      code: itemCode,
      name: product.name,
      uom: "BALE",
      active: true,
      ...optionalGroup(stockGroupId),
    })
    .returning({ id: stockItems.id });
  return created.id;
}
