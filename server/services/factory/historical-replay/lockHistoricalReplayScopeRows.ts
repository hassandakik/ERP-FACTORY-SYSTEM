import type { ReplayQueryExecutor, ReplayScopeInternal } from "./types";
import { emptyScope, sortNumbers } from "./exactScopeV6Helpers";
export { emptyScope, sortNumbers };
export { emptySummary } from "./scopeHelpers";

export async function lockHistoricalReplayScopeRows(params: {
  companyId: number;
  selectedSupplierIds: Set<number>;
  includeCompletedBatches: boolean;
  includeFinalizedBales: boolean;
  executor: ReplayQueryExecutor;
  lockRows?: boolean;
}) {
  const {
    companyId,
    selectedSupplierIds,
    includeCompletedBatches,
    includeFinalizedBales,
    executor,
    lockRows = false,
  } = params;
  const requestedSupplierIds = sortNumbers([...selectedSupplierIds]);
  if (requestedSupplierIds.length === 0)
    return { done: true as const, value: emptyScope() satisfies Awaited<Promise<ReplayScopeInternal>> };

  if (lockRows) {
    await executor.query(
      `SELECT id FROM factory_suppliers
       WHERE id = ANY($1) AND company_id = $2
       FOR UPDATE`,
      [requestedSupplierIds, companyId]
    );
    await executor.query(
      `SELECT id FROM factory_containers
       WHERE supplier_id = ANY($1)
         AND company_id = $2
         AND deleted_at IS NULL
       FOR UPDATE`,
      [requestedSupplierIds, companyId]
    );
    await executor.query(
      `SELECT frs.id
       FROM factory_raw_stock frs
       JOIN factory_containers fc ON fc.id = frs.container_id
       WHERE frs.company_id = $1
         AND fc.supplier_id = ANY($2)
         AND frs.deleted_at IS NULL
       FOR UPDATE OF frs`,
      [companyId, requestedSupplierIds]
    );
  }
  return {
    done: false as const,
    companyId,
    selectedSupplierIds,
    includeCompletedBatches,
    includeFinalizedBales,
    executor,
    lockRows,
  };
}
