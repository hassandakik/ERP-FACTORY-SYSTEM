/** Finds a bale's product by id, falling back to its article code (bales with a null/0 productId). */
export function productLookup<P extends { id: number; articleCode: string | null }>(allProducts: P[]) {
  // Primary lookup: by product id
  const productById = new Map(allProducts.map((p) => [p.id, p]));
  // Fallback lookup: by articleCode (for bales where productId is null/0)
  const productByArticleCode = new Map<string, P>();
  for (const p of allProducts) if (p.articleCode) productByArticleCode.set(p.articleCode.toLowerCase(), p);

  return (bale: { productId: number | null; articleCode: string | null }) => {
    const byId = bale.productId ? productById.get(bale.productId) : undefined;
    if (byId) return byId;
    return bale.articleCode ? productByArticleCode.get(bale.articleCode.toLowerCase()) : undefined;
  };
}
