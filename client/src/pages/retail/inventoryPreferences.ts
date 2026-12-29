import { z } from "zod";
import { retailCatalogHeaderContract } from "@shared/retailCatalogHeaderFilters";
import type { RetailInventoryFilters } from "./useRetailInventoryFilterState";

const text = z.string().max(512);
const preferences = z.object({
  locationId: z.string().regex(/^(?:[1-9]\d*|)$/),
  categoryKey: text.nullable(),
  expandedBrandKey: text.nullable(),
  size: text,
  color: text,
  stockStatus: z.enum(["in", "low", "out", "all"]),
  photoStatus: z.enum(["all", "with", "without"]),
  priceStatus: z.enum(["all", "priced", "unpriced"]),
  showArchived: z.boolean(),
  sort: z.enum(["newest", "brand", "name"]),
  search: text,
  receiptFilters: z.object({ sack: text, receivedFrom: text, receivedTo: text }),
  headerFilters: z.string().refine((value) => !value || !!retailCatalogHeaderContract.parse(value)),
});
type Preferences = z.infer<typeof preferences>;
export function readInventoryPreferences(key?: string): Partial<Preferences> {
  if (!key) return {};
  try {
    return preferences.parse(JSON.parse(localStorage.getItem(key) ?? "null"));
  } catch {
    return {};
  }
}
export function inventorySnapshot(filters: RetailInventoryFilters) {
  const parsed = preferences.safeParse(filters);
  return parsed.success ? JSON.stringify(parsed.data) : null;
}
export function saveInventoryPreferences(key: string | undefined, snapshot: string | null) {
  if (!key || !snapshot) return;
  try {
    localStorage.setItem(key, snapshot);
  } catch {
    /* Storage is optional in private browsing. */
  }
}
