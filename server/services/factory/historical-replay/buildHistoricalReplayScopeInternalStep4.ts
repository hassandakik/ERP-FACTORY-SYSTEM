// Extracted from ./selectedScope.ts
import { toMoney } from "../../../lib/money";
import type { buildHistoricalReplayScopeInternalStep3 } from "./buildHistoricalReplayScopeInternalStep3";
import type { buildHistoricalReplayScopeInternalStep2 } from "./buildHistoricalReplayScopeInternalStep2";
import type { buildHistoricalReplayScopeInternalStep1 } from "./buildHistoricalReplayScopeInternalStep1";

export async function buildHistoricalReplayScopeInternalStep4({
  plan,
  eligibleClosureBatchIds,
  canonicals,
  canonicalRateByContainer,
  safeSupplierIds,
  executor,
  companyId,
}: Pick<
  Awaited<ReturnType<typeof buildHistoricalReplayScopeInternalStep3>>,
  "plan" | "eligibleClosureBatchIds" | "canonicals" | "canonicalRateByContainer"
> &
  Pick<
    Extract<Awaited<ReturnType<typeof buildHistoricalReplayScopeInternalStep2>>, { done: false }>,
    "safeSupplierIds"
  > &
  Pick<
    Extract<Awaited<ReturnType<typeof buildHistoricalReplayScopeInternalStep1>>, { done: false }>,
    "executor" | "companyId"
  >) {
  const batchCorrections = plan.changedBatchCorrections.filter((correction) =>
    eligibleClosureBatchIds.has(correction.batchId)
  );
  const batchIdsToUpdate = batchCorrections.map((correction) => correction.batchId);
  const sourceCorrections = new Map(
    [...plan.sourceCorrections].filter(([, correction]) => eligibleClosureBatchIds.has(correction.batchId))
  );
  const sourceIdsToUpdate = [...sourceCorrections.keys()];

  const containerIdsToUpdate = canonicals
    .filter((canonical) => {
      const supplierId = canonical.universe.container.supplierId;
      if (canonical.fxUnresolved || supplierId == null || !safeSupplierIds.has(supplierId)) return false;
      return (
        Math.abs(canonical.canonicalCostPerKgUsd - canonical.storedCostPerKgUsd) > 0.000001 ||
        Math.abs(canonical.canonicalTotalUsd - canonical.storedTotalUsd) > 0.01
      );
    })
    .map((canonical) => canonical.universe.container.id);

  const rawStockIdToContainer = new Map<number, number>();
  if (containerIdsToUpdate.length > 0) {
    const rawStockResult = await executor.query<{
      id: number;
      container_id: number;
      cost_per_kg_usd: string | null;
    }>(
      `SELECT id, container_id, cost_per_kg_usd
       FROM factory_raw_stock
       WHERE company_id = $1
         AND container_id = ANY($2)
         AND deleted_at IS NULL`,
      [companyId, containerIdsToUpdate]
    );
    for (const row of rawStockResult.rows) {
      const expected = canonicalRateByContainer.get(row.container_id);
      if (expected == null) continue;
      const stored = toMoney(row.cost_per_kg_usd).toNumber();
      if (Math.abs(expected - stored) > 0.000001) rawStockIdToContainer.set(row.id, row.container_id);
    }
  }
  return {
    batchCorrections,
    batchIdsToUpdate,
    sourceCorrections,
    sourceIdsToUpdate,
    containerIdsToUpdate,
    rawStockIdToContainer,
  };
}
