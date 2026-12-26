export type DoubleStickerColor = string | null;

export type DoubleStickerSelection = {
  productIds: ReadonlySet<number>;
  colorSlugs: ReadonlySet<DoubleStickerColor>;
};

export function doubleStickerSelection(
  productIds: readonly number[],
  colorSlugs: readonly DoubleStickerColor[]
): DoubleStickerSelection {
  return { productIds: new Set(productIds), colorSlugs: new Set(colorSlugs) };
}

/** Match the product's assigned label design, independently of the priority-scan color. */
export function stickerCopiesForProduct(
  selection: DoubleStickerSelection,
  product: { id: number; labelDesignColor?: string | null }
): 1 | 2 {
  return selection.productIds.has(product.id) || selection.colorSlugs.has(product.labelDesignColor || null) ? 2 : 1;
}

export function readDoubleStickerRules(settings: Record<string, unknown>) {
  const productIds = Array.isArray(settings.doubleStickerProductIds)
    ? settings.doubleStickerProductIds.filter((id): id is number => Number.isSafeInteger(id) && id > 0)
    : [];
  const colorSlugs = Array.isArray(settings.doubleStickerColorSlugs)
    ? settings.doubleStickerColorSlugs.filter(
        (slug): slug is DoubleStickerColor => slug === null || (typeof slug === "string" && slug.length > 0)
      )
    : [];
  return { productIds, colorSlugs };
}
