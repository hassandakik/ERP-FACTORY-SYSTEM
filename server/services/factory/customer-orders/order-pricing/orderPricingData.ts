import type { DbTransaction } from "../../../../db";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";

/** Current selling prices by lower-case article code. */
export async function cataloguePricesTx(tx: DbTransaction, articleCodes: string[], companyId: number) {
  // 2a. Bulk-fetch current selling prices by article code (primary path)
  const cataloguePriceMap = new Map<string, string>(); // lowerArticleCode → sellingPrice
  if (articleCodes.length > 0) {
    const catalogueRows = await tx
      .select({
        articleCode: factoryBaleProducts.articleCode,
        sellingPrice: factoryBaleProducts.sellingPrice,
      })
      .from(factoryBaleProducts)
      .where(and(eq(factoryBaleProducts.companyId, companyId), inArray(factoryBaleProducts.articleCode, articleCodes)));

    indexCataloguePrices();

    function indexCataloguePrices() {
      for (const r of catalogueRows) {
        if (r.articleCode && r.sellingPrice != null) {
          cataloguePriceMap.set(r.articleCode.toLowerCase().trim(), r.sellingPrice);
        }
      }
    }
  }
  return cataloguePriceMap;
}

/** Selling prices through each bale's own product, for bales whose article code is not in the catalogue. */
export async function baleProductPricesTx(tx: DbTransaction, baleIds: number[]) {
  // 2b. Fallback: also pull prices via factoryBales.productId chain
  //     This covers cases where the article code in the bale doesn't match the catalogue entry.
  const baleIdPriceMap = new Map<number, string>(); // baleId → sellingPrice
  if (baleIds.length > 0) {
    const chainRows = await tx
      .select({ baleId: factoryBales.id, sellingPrice: factoryBaleProducts.sellingPrice })
      .from(factoryBales)
      .innerJoin(factoryBaleProducts, eq(factoryBaleProducts.id, factoryBales.productId))
      .where(inArray(factoryBales.id, baleIds));
    for (const r of chainRows) {
      if (r.baleId && r.sellingPrice != null) baleIdPriceMap.set(r.baleId, r.sellingPrice);
    }
  }
  return baleIdPriceMap;
}
