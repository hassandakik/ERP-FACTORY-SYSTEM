/**
 * Reference lists without an entry in the typed endpoint registry, read by the
 * background reference prefetch (`contexts/referencePrefetchPlan.ts`).
 */
export const REFERENCE_LIST_PATHS = {
  fixedAssets: "/api/fixed-assets",
  stockCategories: "/api/stock-categories",
  stockGrades: "/api/stock-grades",
} as const;
