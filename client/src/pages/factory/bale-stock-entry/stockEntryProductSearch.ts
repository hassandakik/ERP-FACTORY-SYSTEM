import { productMatchesSearch, type SearchableFactoryProduct } from "@shared/factoryProductSearch";

/** Keep explicitly typed slash abbreviations (S/S, L/S) distinct from ordinary words. */
export function stockEntryProductMatchesSearch(product: SearchableFactoryProduct, term: string): boolean {
  const needle = term.trim().toLowerCase().replace(/\s*\/\s*/g, "/");
  if (!needle.includes("/")) return productMatchesSearch(product, term);

  return [product.articleCode, product.code, product.name, product.nameAr, product.nameFr].some((field) =>
    field?.toLowerCase().replace(/\s*\/\s*/g, "/").includes(needle)
  );
}
