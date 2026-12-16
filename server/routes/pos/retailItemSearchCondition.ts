// Extracted from ./registerRetailCustomerHistoryRoutes.ts: the sale-item search used by both history searches.
import { or } from "drizzle-orm";
import { retailBrands, retailProductVariants, retailProducts } from "@shared/schema";
import { defined } from "@shared/defined";
import { punctuationInsensitiveSearch } from "../../lib/searchNormalization";

/** Matches a sale item whose product name/code, variant sku/barcode/color/size or brand contains the search. */
export function retailItemSearchCondition(search: string) {
  return defined(
    or(
      punctuationInsensitiveSearch(retailProducts.name, search),
      punctuationInsensitiveSearch(retailProducts.code, search),
      punctuationInsensitiveSearch(retailProductVariants.sku, search),
      punctuationInsensitiveSearch(retailProductVariants.barcode, search),
      punctuationInsensitiveSearch(retailProductVariants.color, search),
      punctuationInsensitiveSearch(retailProductVariants.size, search),
      punctuationInsensitiveSearch(retailBrands.name, search)
    ),
    "search filter"
  );
}
