// Extracted from ./registerRetailQuickAddRoutes.ts (brand, style and variant uniqueness checks of a quick-add intake).
import { and, eq, inArray, sql } from "drizzle-orm";
import { RETAIL_NO_BRAND_NAME, retailBrands, retailProducts, retailProductVariants } from "@shared/schema";
import type { DbTransaction } from "../db";
import { getOrCreateBrand } from "../services/retail/retailBrands";
import {
  RetailQuickAddConflictError,
  normalize,
  productCodeFor,
  type RetailQuickAddInput,
} from "./validateQuickAddVariants";

type RetailBrand = typeof retailBrands.$inferSelect;

export async function resolveQuickAddBrand(tx: DbTransaction, companyId: number, input: RetailQuickAddInput) {
  let brand;
  if (input.brandId) {
    [brand] = await tx
      .select()
      .from(retailBrands)
      .where(and(eq(retailBrands.id, input.brandId), eq(retailBrands.companyId, companyId)))
      .limit(1);
    if (!brand) throw new Error("Brand not found for this company");
  } else {
    brand = await getOrCreateBrand(tx, companyId, input.brandName || RETAIL_NO_BRAND_NAME);
  }
  return brand;
}

async function createRetailStyle(tx: DbTransaction, companyId: number, brand: RetailBrand, input: RetailQuickAddInput) {
  let code = productCodeFor(brand.name, input.name);
  for (let attempt = 2; attempt < 50; attempt += 1) {
    const [clash] = await tx
      .select({ id: retailProducts.id })
      .from(retailProducts)
      .where(and(eq(retailProducts.companyId, companyId), eq(retailProducts.code, code)))
      .limit(1);
    if (!clash) break;
    code = productCodeFor(brand.name, input.name, `-${attempt}`);
  }
  const [created] = await tx
    .insert(retailProducts)
    .values({
      companyId,
      code,
      name: input.name,
      brandId: brand.id,
      category: input.category || null,
      description: input.description || null,
      imageUrls: [],
      active: true,
    })
    .returning({ id: retailProducts.id });
  return created.id;
}

/** The existing style with this brand and name (reactivated when inactive), or a newly created one. */
export async function findOrCreateRetailStyle(
  tx: DbTransaction,
  companyId: number,
  brand: RetailBrand,
  input: RetailQuickAddInput
) {
  // Serialize intake for the same company style so two phones cannot create twin styles.
  const styleLockKey = "retail-style:" + companyId + ":" + brand.id;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${styleLockKey}))`);
  const [existingProduct] = await tx
    .select({ id: retailProducts.id, code: retailProducts.code, active: retailProducts.active })
    .from(retailProducts)
    .where(
      and(
        eq(retailProducts.companyId, companyId),
        eq(retailProducts.brandId, brand.id),
        sql`lower(regexp_replace(btrim(${retailProducts.name}), '\\s+', ' ', 'g')) = ${normalize(input.name)}`
      )
    )
    .limit(1);

  if (!existingProduct) {
    return { productId: await createRetailStyle(tx, companyId, brand, input), createdProduct: true };
  }
  const productId = existingProduct.id;
  if (!existingProduct.active) {
    await tx
      .update(retailProducts)
      .set({ active: true, updatedAt: new Date() })
      .where(eq(retailProducts.id, productId));
  }
  return { productId, createdProduct: false };
}

/** Refuses a color/size the style already has, or a typed barcode another variant owns. */
export async function assertQuickAddVariantsAreNew(
  tx: DbTransaction,
  companyId: number,
  productId: number,
  input: RetailQuickAddInput
) {
  const existingVariants = await tx
    .select({
      id: retailProductVariants.id,
      color: retailProductVariants.color,
      size: retailProductVariants.size,
      barcode: retailProductVariants.barcode,
      active: retailProductVariants.active,
    })
    .from(retailProductVariants)
    .where(and(eq(retailProductVariants.companyId, companyId), eq(retailProductVariants.productId, productId)));
  for (const variant of input.variants) {
    const clash = existingVariants.find(
      (row) => normalize(row.color) === normalize(variant.color) && normalize(row.size) === normalize(variant.size)
    );
    if (clash) {
      throw new RetailQuickAddConflictError(
        `${variant.color} / ${variant.size} already exists for this style (barcode ${clash.barcode}). Use Receive stock to add quantity.`,
        { code: "VARIANT_EXISTS", variantId: clash.id, barcode: clash.barcode, productId }
      );
    }
  }
}

/** Typed barcodes of the intake, refused when another variant already owns one. */
export async function assertTypedBarcodesAreFree(tx: DbTransaction, companyId: number, input: RetailQuickAddInput) {
  const typedBarcodes = input.variants.map((variant) => variant.barcode).filter(Boolean);
  if (typedBarcodes.length) {
    const owners = await tx
      .select({ id: retailProductVariants.id, barcode: retailProductVariants.barcode })
      .from(retailProductVariants)
      .where(
        and(eq(retailProductVariants.companyId, companyId), inArray(retailProductVariants.barcode, typedBarcodes))
      );
    if (owners.length) {
      throw new RetailQuickAddConflictError(`Barcode already exists: ${owners[0].barcode}`, {
        code: "BARCODE_EXISTS",
        variantId: owners[0].id,
        barcode: owners[0].barcode,
      });
    }
  }
  return typedBarcodes;
}
