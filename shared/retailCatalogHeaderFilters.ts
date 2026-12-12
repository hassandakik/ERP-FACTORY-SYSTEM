import { createColumnHeaderContract } from "./columnHeaderFilters";

export const retailCatalogHeaderFields = ["product", "variants", "units", "location", "minSellingPrice", "maxSellingPrice"] as const;
export type RetailCatalogHeaderField = (typeof retailCatalogHeaderFields)[number];
export const retailCatalogHeaderKinds = {
  product: "text",
  variants: "number",
  units: "number",
  location: "text",
  minSellingPrice: "number",
  maxSellingPrice: "number",
} as const;
export const retailCatalogHeaderContract = createColumnHeaderContract(
  retailCatalogHeaderFields,
  retailCatalogHeaderKinds,
  true
);
export type RetailCatalogHeaders =
  ReturnType<typeof retailCatalogHeaderContract.parse> extends infer Parsed ? Exclude<Parsed, null> : never;
