// Extracted from ./retailImportBatch.ts
import type { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { locations, retailImportRowSchema, retailProductVariants, retailProducts } from "@shared/schema";
import type { DbTransaction } from "../db";
import { getOrCreateBrand } from "../services/retail/retailBrands";
import { normalize } from "./retailRoutesLoadProducts";

export type RetailImportRow = z.infer<typeof retailImportRowSchema>;
type BarcodeOwner = { id: number; barcode: string; productId: number; color: string; size: string };

/** Company locations, barcode owners, products and variants the import resolves rows against. */
export type RetailImportCatalog = {
  locationMap: Map<string, number>;
  existingByBarcode: Map<string, BarcodeOwner>;
  productCache: Map<string, { id: number; name: string }>;
  variantCache: Map<string, { id: number; barcode: string }>;
};

async function loadImportBarcodeOwners(tx: DbTransaction, companyId: number, rows: RetailImportRow[]) {
  const existingBarcodeRows = await tx
    .select({
      id: retailProductVariants.id,
      barcode: retailProductVariants.barcode,
      productId: retailProductVariants.productId,
      color: retailProductVariants.color,
      size: retailProductVariants.size,
    })
    .from(retailProductVariants)
    .where(
      and(
        eq(retailProductVariants.companyId, companyId),
        inArray(
          retailProductVariants.barcode,
          rows.map((row: { barcode: string }) => row.barcode)
        )
      )
    );
  return new Map(
    existingBarcodeRows.map((row: { id: number; barcode: string; productId: number; color: string; size: string }) => [
      normalize(row.barcode),
      row,
    ])
  );
}

export async function loadRetailImportCatalog(
  tx: DbTransaction,
  companyId: number,
  rows: RetailImportRow[]
): Promise<RetailImportCatalog> {
  const companyLocations = await tx
    .select({ id: locations.id, code: locations.code, name: locations.name })
    .from(locations)
    .where(and(eq(locations.companyId, companyId), eq(locations.active, true)));
  const locationMap = new Map<string, number>();
  for (const location of companyLocations) {
    locationMap.set(normalize(location.code), location.id);
    locationMap.set(normalize(location.name), location.id);
  }

  const existingByBarcode = await loadImportBarcodeOwners(tx, companyId, rows);

  const productCache = new Map<string, { id: number; name: string }>();
  const existingProducts = await tx
    .select({ id: retailProducts.id, code: retailProducts.code, name: retailProducts.name })
    .from(retailProducts)
    .where(eq(retailProducts.companyId, companyId));
  for (const product of existingProducts) productCache.set(normalize(product.code), product);

  const variantCache = new Map<string, { id: number; barcode: string }>();
  const allVariants = await tx
    .select({
      id: retailProductVariants.id,
      productId: retailProductVariants.productId,
      color: retailProductVariants.color,
      size: retailProductVariants.size,
      barcode: retailProductVariants.barcode,
    })
    .from(retailProductVariants)
    .where(eq(retailProductVariants.companyId, companyId));
  for (const variant of allVariants) {
    variantCache.set(`${variant.productId}|${normalize(variant.color)}|${normalize(variant.size)}`, {
      id: variant.id,
      barcode: variant.barcode,
    });
  }
  return { locationMap, existingByBarcode, productCache, variantCache };
}

/** The row's product by code, created (with its brand) when the company does not have it yet. */
export async function ensureImportProduct(
  tx: DbTransaction,
  companyId: number,
  row: RetailImportRow,
  catalog: RetailImportCatalog
) {
  const productKey = normalize(row.code);
  const product = catalog.productCache.get(productKey);
  const brand = await getOrCreateBrand(tx, companyId, row.brand);

  if (product) return { product, created: false };
  const [created] = await tx
    .insert(retailProducts)
    .values({
      companyId,
      code: row.code,
      name: row.name,
      brandId: brand.id,
      category: row.category || null,
      description: row.description || null,
      imageUrls: row.imageUrl ? [row.imageUrl] : [],
      active: true,
    })
    .returning({ id: retailProducts.id, name: retailProducts.name });
  catalog.productCache.set(productKey, created);
  return { product: created, created: true };
}
