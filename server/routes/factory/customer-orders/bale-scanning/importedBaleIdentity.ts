import type { factoryBales, factoryBaleProducts } from "@shared/schema";

export function importedBaleIdentity(
  bale: Pick<typeof factoryBales.$inferSelect, "productId" | "articleCode" | "productName" | "baleCode">,
  products: readonly (typeof factoryBaleProducts.$inferSelect)[]
) {
  const product = bale.productId ? products.find((p) => p.id === bale.productId) : null;
  const effectiveArticleCode = String(bale.articleCode || product?.articleCode || "").trim();
  return {
    effectiveArticleCode,
    articleCode: effectiveArticleCode || bale.articleCode,
    baleName: product?.name || bale.productName || effectiveArticleCode || bale.baleCode,
    sellingPrice: product?.sellingPrice,
  };
}
