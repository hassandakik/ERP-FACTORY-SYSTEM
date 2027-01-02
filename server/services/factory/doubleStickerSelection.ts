import { factorySettings } from "@shared/schema";
import { doubleStickerSelection, readDoubleStickerRules } from "@shared/doubleStickerSelection";
import { eq } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { listCompanyLabelColors } from "./companyLabelColors";

/** Stock entry holds the same company lock used by the settings writer. Read once per batch. */
export async function loadDoubleStickerSelectionTx(tx: DbTransaction, companyId: number) {
  const [row] = await tx
    .select({ extraSettings: factorySettings.extraSettings })
    .from(factorySettings)
    .where(eq(factorySettings.companyId, companyId));
  const { productIds, colorSlugs, excludedIds } = readDoubleStickerRules(
    (row?.extraSettings ?? {}) as Record<string, unknown>
  );
  if (!colorSlugs.some((slug) => slug !== null)) {
    return doubleStickerSelection(productIds, colorSlugs, excludedIds);
  }

  // Ignore rules referring to removed custom colors; do not silently make an
  // old or invalid slug equivalent to a product with no assigned color.
  const available = new Set((await listCompanyLabelColors(companyId, tx)).map((color) => color.slug));
  return doubleStickerSelection(
    productIds,
    colorSlugs.filter((slug) => slug === null || available.has(slug)),
    excludedIds
  );
}
