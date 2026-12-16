// Extracted from ./registerRetailCartRoutes.ts
import { and, eq, sql } from "drizzle-orm";
import { retailBrands, retailProducts, retailProductVariants, retailVariantInventory } from "@shared/schema";
import { db } from "../../db";
import { retailSellableQuantitySql } from "../../services/retail/retailSackPosAvailability";

export async function findRetailBarcode(companyId: number, locationId: number, barcode: string) {
  const sellable = retailSellableQuantitySql(
    companyId,
    sql`${retailProductVariants.id}`,
    sql`${locationId}`,
    sql`${retailVariantInventory.quantity}`
  );
  const lookup = (match: ReturnType<typeof eq>) =>
    db
      .select({
        variantId: retailProductVariants.id,
        productId: retailProducts.id,
        code: retailProducts.code,
        name: retailProducts.name,
        category: retailProducts.category,
        brand: retailBrands.name,
        color: retailProductVariants.color,
        variantImageUrls: retailProductVariants.imageUrls,
        productImageUrls: retailProducts.imageUrls,
        size: retailProductVariants.size,
        sku: retailProductVariants.sku,
        barcode: retailProductVariants.barcode,
        price: retailProductVariants.sellingPrice,
        quantity: sellable,
        variantActive: retailProductVariants.active,
        productActive: retailProducts.active,
      })
      .from(retailProductVariants)
      .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
      .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
      .leftJoin(
        retailVariantInventory,
        and(
          eq(retailVariantInventory.variantId, retailProductVariants.id),
          eq(retailVariantInventory.locationId, locationId),
          eq(retailVariantInventory.companyId, companyId)
        )
      )
      .where(and(eq(retailProductVariants.companyId, companyId), match))
      .limit(1);
  // Exact match first; scanners and keyboards sometimes change letter case of alphanumeric codes.
  let [row] = await lookup(eq(retailProductVariants.barcode, barcode));
  if (!row) [row] = await lookup(sql`lower(${retailProductVariants.barcode}) = lower(${barcode})`);
  return row;
}
