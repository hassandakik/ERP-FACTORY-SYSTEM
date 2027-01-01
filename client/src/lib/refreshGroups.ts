import type { InvalidateOptions, InvalidateQueryFilters, QueryKey } from "@tanstack/react-query";
import { API } from "@/lib/api/endpoints";
import { FACTORY_ADVANCE_PATHS } from "@/lib/api/factoryAdvancePaths";
import { queryClient } from "@/lib/queryClient";

/**
 * Lists that go out of date together. Name the group instead of listing its queries
 * again, so a list added later is refreshed after every save that changes it:
 *
 *   useSaveAction({ ..., invalidate: refreshGroups.stockItems })
 *   useSaveAction({ ..., invalidate: [...refreshGroups.factoryAdvances, [API.factory.workers.path]] })
 */
export const refreshGroups = {
  /** The product list and the short version used by pickers. */
  stockItems: [[API.stockItems.list.path], [API.stockItems.light.path]],
  /** A mix takes raw material, so both change together. */
  mixesAndRawStock: [[API.factory.mixBatches.path], [API.factory.rawStock.path]],
  /** Advances to factory workers, and those still without a voucher. */
  factoryAdvances: [[FACTORY_ADVANCE_PATHS.list], [FACTORY_ADVANCE_PATHS.unvouchered]],
  /** A factory payroll run also settles advances and changes what each worker is owed. */
  factoryPayroll: [
    [API.factory.payrolls.path],
    [FACTORY_ADVANCE_PATHS.list],
    [FACTORY_ADVANCE_PATHS.unvouchered],
    [API.factory.workers.path],
  ],
  /** Every view of the Retail catalog: the styles, their stock and the till. */
  retailCatalog: [
    ["retail-products"],
    ["retail-product"],
    ["retail-catalog-navigation"],
    ["retail-catalog-facets"],
    ["retail-pos-items"],
  ],
} satisfies Record<string, QueryKey[]>;

/** Query keys, or filters for anything else, to load again after a change. */
export type RefreshTargets = readonly (QueryKey | InvalidateQueryFilters)[];

/** Starts loading each list again and settles when all of them are loaded. */
export async function refreshListsAndWait(lists: RefreshTargets, options?: InvalidateOptions): Promise<void> {
  await Promise.all(
    lists.map((target) => {
      const filters = Array.isArray(target) ? { queryKey: target } : (target as InvalidateQueryFilters);
      return options ? queryClient.invalidateQueries(filters, options) : queryClient.invalidateQueries(filters);
    })
  );
}

/** Loads a group again from code that is not a save action. */
export function refreshLists(lists: RefreshTargets, options?: InvalidateOptions): void {
  void refreshListsAndWait(lists, options);
}
