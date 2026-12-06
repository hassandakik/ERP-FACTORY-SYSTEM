import { createColumnHeaderContract } from "./columnHeaderFilters";

export const retailCatalogHeaderFields = ["product"] as const;
export type RetailCatalogHeaderField = (typeof retailCatalogHeaderFields)[number];
export const retailCatalogHeaderContract = createColumnHeaderContract(retailCatalogHeaderFields, { product: "text" });
export type RetailCatalogHeaders =
  ReturnType<typeof retailCatalogHeaderContract.parse> extends infer Parsed ? Exclude<Parsed, null> : never;
