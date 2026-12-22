import { eq, and, exists, type SQL } from "drizzle-orm";
import {
  retailPosSaleItems,
  retailProductVariants,
  retailProducts,
  retailBrands,
  retailPosSales,
} from "@shared/schema";
import { db } from "../../db";
import { retailItemSearchCondition } from "../../routes/pos/retailItemSearchCondition";
export function applySearchFilters(conditions: SQL[], companyId: number, query: { barcode?: string; search?: string }) {
  if (query.barcode || query.search) {
    const itemConditions = [
      eq(retailPosSaleItems.companyId, companyId),
      eq(retailPosSaleItems.saleId, retailPosSales.id),
    ];
    if (query.barcode) itemConditions.push(eq(retailProductVariants.barcode, query.barcode));
    if (query.search) itemConditions.push(retailItemSearchCondition(query.search));
    conditions.push(
      exists(
        db
          .select({ id: retailPosSaleItems.id })
          .from(retailPosSaleItems)
          .innerJoin(retailProductVariants, eq(retailProductVariants.id, retailPosSaleItems.variantId))
          .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
          .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
          .where(and(...itemConditions))
      )
    );
  }
}
