import { and, eq } from "drizzle-orm";
import { retailProductVariants, storedFiles } from "@shared/schema";
import { db } from "../../db";

/** Append a company-owned image to the exact variant, optionally making it the cover; never edit stock or pricing. */
export async function appendRetailVariantPhoto(companyId: number, productId: number, variantId: number, fileId: number, makeMain = false) {
  return db.transaction(async (tx) => {
    const [file] = await tx
      .select({ id: storedFiles.id, fileType: storedFiles.fileType })
      .from(storedFiles)
      .where(and(eq(storedFiles.id, fileId), eq(storedFiles.companyId, companyId)))
      .limit(1);
    if (!file || !file.fileType || !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.fileType)) {
      throw new Error("Uploaded image not found in this company");
    }

    const scope = and(
      eq(retailProductVariants.companyId, companyId),
      eq(retailProductVariants.productId, productId),
      eq(retailProductVariants.id, variantId)
    );
    const [variant] = await tx
      .select({ imageUrls: retailProductVariants.imageUrls })
      .from(retailProductVariants)
      .where(scope)
      .for("update");
    if (!variant) throw new Error("Retail variant not found in this product");

    const url = `/api/retail/media/${file.id}`;
    const exists = variant.imageUrls.includes(url);
    if (exists && (!makeMain || variant.imageUrls[0] === url)) return variant.imageUrls;
    if (!exists && variant.imageUrls.length >= 4) throw new Error("Variant image limit reached (4)");
    const imageUrls = makeMain
      ? [url, ...variant.imageUrls.filter((previous) => previous !== url)]
      : [...variant.imageUrls, url];
    await tx.update(retailProductVariants).set({ imageUrls, updatedAt: new Date() }).where(scope);
    return imageUrls;
  });
}
