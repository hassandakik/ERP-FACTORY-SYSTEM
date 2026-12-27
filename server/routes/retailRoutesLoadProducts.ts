// Extracted from ./retailRoutes.ts to keep that module under the source-size cap.
import type { Request } from "express";
import { loadProducts, normalize } from "../services/retailLoadProducts";

export function filterProducts(products: Awaited<ReturnType<typeof loadProducts>>, query: Request["query"]) {
  const search = normalize(String(query.search ?? ""));
  const brandId = Number(query.brandId || 0);
  const color = normalize(String(query.color ?? ""));
  const size = normalize(String(query.size ?? ""));
  const category = normalize(String(query.category ?? ""));
  const locationId = Number(query.locationId || 0);
  const stockStatus = String(query.stockStatus ?? "all");

  return products.filter((product) => {
    if (
      search &&
      !normalize(
        `${product.code} ${product.name} ${product.brand.name} ${product.variants
          .map((variant) => `${variant.color} ${variant.size} ${variant.barcode} ${variant.sku ?? ""}`)
          .join(" ")}`
      ).includes(search)
    ) {
      return false;
    }
    if (brandId && product.brand.id !== brandId) return false;
    const assignCategory = () => {
      if (category && normalize(product.category ?? "") !== category) return false;
      if (color && !product.variants.some((variant) => normalize(variant.color) === color)) return false;
      if (size && !product.variants.some((variant) => normalize(variant.size) === size)) return false;
      if (
        locationId &&
        !product.variants.some((variant) => variant.stocks.some((stock) => stock.locationId === locationId))
      ) {
        return false;
      }
      if (stockStatus === "out" && product.totalQuantity !== 0) return false;
      if (
        stockStatus === "low" &&
        !product.variants.some((variant) => variant.quantity > 0 && variant.quantity <= variant.lowStockThreshold)
      ) {
        return false;
      }
      if (stockStatus === "in" && product.totalQuantity <= 0) return false;
      return true;
    };
    return assignCategory();
  });
}
