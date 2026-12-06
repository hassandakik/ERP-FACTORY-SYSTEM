import { createColumnHeaderContract } from "./columnHeaderFilters";

export const retailCatalogHeaderFields = ["product", "variants", "units", "location"] as const;
export type RetailCatalogHeaderField = (typeof retailCatalogHeaderFields)[number];
export const retailCatalogHeaderKinds = {
  product: "text",
  variants: "number",
  units: "number",
  location: "text",
} as const;
export const retailCatalogHeaderContract = createColumnHeaderContract(
  retailCatalogHeaderFields,
  retailCatalogHeaderKinds
);
export type RetailCatalogHeaders =
  ReturnType<typeof retailCatalogHeaderContract.parse> extends infer Parsed ? Exclude<Parsed, null> : never;
