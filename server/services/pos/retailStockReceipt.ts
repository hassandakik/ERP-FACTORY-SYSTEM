import type { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import {
  locations,
  retailBrands,
  retailProductVariants,
  retailProducts,
  retailStockOperations,
  retailVariantInventory,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { retailReceiptInput } from "../../routes/pos/retailStockOpsRoutesSchemas";

export const toNumber = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Variant identity + stock at every location, used by barcode stock operations. */
export async function loadVariantStock(companyId: number, match: ReturnType<typeof eq>, allowed: number[] | null) {
  const [variant] = await db
    .select({
      variantId: retailProductVariants.id,
      productId: retailProducts.id,
      name: retailProducts.name,
      brand: retailBrands.name,
      color: retailProductVariants.color,
      size: retailProductVariants.size,
      barcode: retailProductVariants.barcode,
      barcodeSource: retailProductVariants.barcodeSource,
      sku: retailProductVariants.sku,
      cost: retailProductVariants.cost,
      sellingPrice: retailProductVariants.sellingPrice,
      imageUrls: retailProductVariants.imageUrls,
      productImageUrls: retailProducts.imageUrls,
      active: retailProductVariants.active,
      productActive: retailProducts.active,
    })
    .from(retailProductVariants)
    .innerJoin(retailProducts, eq(retailProducts.id, retailProductVariants.productId))
    .leftJoin(retailBrands, eq(retailBrands.id, retailProducts.brandId))
    .where(and(eq(retailProductVariants.companyId, companyId), match))
    .limit(1);
  if (!variant) return null;
  const stocks = await db
    .select({
      locationId: locations.id,
      locationName: locations.name,
      quantity: retailVariantInventory.quantity,
    })
    .from(retailVariantInventory)
    .innerJoin(locations, eq(locations.id, retailVariantInventory.locationId))
    .where(
      and(
        eq(retailVariantInventory.companyId, companyId),
        eq(retailVariantInventory.variantId, variant.variantId),
        allowed ? inArray(retailVariantInventory.locationId, allowed) : undefined
      )
    )
    .orderBy(locations.name);
  const { productImageUrls, productActive, ...rest } = variant;
  const variantImages = Array.isArray(rest.imageUrls) ? rest.imageUrls : [];
  return {
    ...rest,
    brand: rest.brand ?? "Other / No Brand",
    active: Boolean(rest.active && productActive),
    // Exact variant images first, then generic style images; no sibling colors/sizes.
    imageUrls: [...variantImages, ...(Array.isArray(productImageUrls) ? productImageUrls : [])],
    cost: toNumber(rest.cost),
    sellingPrice: toNumber(rest.sellingPrice),
    stocks: stocks.map((stock) => ({ ...stock, quantity: toNumber(stock.quantity) })),
    totalQuantity: stocks.reduce((sum, stock) => sum + toNumber(stock.quantity), 0),
  };
}

export async function beginStockReceipt(
  tx: DbTransaction,
  companyId: number,
  body: z.infer<typeof retailReceiptInput.body>,
  userId: string,
  unitCost: number
) {
  return await tx
    .insert(retailStockOperations)
    .values({
      companyId,
      operationType: "receive",
      idempotencyKey: body.idempotencyKey,
      referenceId: body.reference ?? null,
      createdBy: userId,
      metadata: { locationId: body.locationId, variantId: body.variantId, unitCost, notes: body.notes ?? null },
    })
    .onConflictDoNothing({ target: [retailStockOperations.companyId, retailStockOperations.idempotencyKey] })
    .returning({ id: retailStockOperations.id });
}
