import type { QueryKey } from "@tanstack/react-query";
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
} satisfies Record<string, QueryKey[]>;

/** Loads a group again from code that is not a save action. */
export function refreshLists(lists: readonly QueryKey[]): void {
  for (const queryKey of lists) void queryClient.invalidateQueries({ queryKey });
}
