import { db } from "../../../../db";
import {
  repriceOrderTx,
  notCancelled,
  type PriceUpdate,
  changedPrice,
} from "../../../../routes/factory/customer-orders/order-pricing/repriceOrderTx";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";

interface RepriceOrderFromProductionInput {
  companyId: number;
  orderId: number;
}

export function repriceOrderFromProduction({ companyId, orderId }: RepriceOrderFromProductionInput) {
  return db.transaction((tx) =>
    repriceOrderTx(tx, companyId, orderId, notCancelled, async (_order, orderBales) => {
      // Collect unique article codes and bale IDs
      const articleCodes = [...new Set(orderBales.map((b) => b.articleCode).filter(Boolean) as string[])];
      const baleIds = [...new Set(orderBales.map((b) => b.baleId).filter(Boolean))];

      // Lookup production prices by article code
      const catalogueProdMap = new Map<string, string>();
      if (articleCodes.length > 0) {
        const catRows = await tx
          .select({
            articleCode: factoryBaleProducts.articleCode,
            productionPrice: factoryBaleProducts.productionPrice,
          })
          .from(factoryBaleProducts)
          .where(
            and(eq(factoryBaleProducts.companyId, companyId), inArray(factoryBaleProducts.articleCode, articleCodes))
          );
        for (const r of catRows) {
          if (r.articleCode && r.productionPrice != null) {
            catalogueProdMap.set(r.articleCode.toLowerCase().trim(), r.productionPrice);
          }
        }
      }

      // Fallback: via baleId → product chain
      const baleIdProdMap = new Map<number, string>();
      if (baleIds.length > 0) {
        const chainRows = await tx
          .select({ baleId: factoryBales.id, productionPrice: factoryBaleProducts.productionPrice })
          .from(factoryBales)
          .innerJoin(factoryBaleProducts, eq(factoryBaleProducts.id, factoryBales.productId))
          .where(inArray(factoryBales.id, baleIds));
        for (const r of chainRows) {
          if (r.baleId && r.productionPrice != null) baleIdProdMap.set(r.baleId, r.productionPrice);
        }
      }

      const updates: PriceUpdate[] = [];

      applyProductionPrices();
      return updates;

      function applyProductionPrices() {
        for (const bale of orderBales) {
          const codeKey = bale.articleCode?.toLowerCase().trim();
          const rawPrice =
            (codeKey ? catalogueProdMap.get(codeKey) : undefined) ??
            (bale.baleId ? baleIdProdMap.get(bale.baleId) : undefined) ??
            null;
          const price = changedPrice(rawPrice, bale.priceUsed);
          if (price) updates.push({ baleRowId: bale.id, price });
        }
      }
    })
  );
}
