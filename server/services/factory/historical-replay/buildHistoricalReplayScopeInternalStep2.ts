// Extracted from ./selectedScope.ts
import { type ReplayScopeInternal } from "./types";
import { buildBatchConsumptionEvents, previewHistoricalCostReplayWithExecutor } from "./read-model";
import type { buildHistoricalReplayScopeInternalStep1 } from "./buildHistoricalReplayScopeInternalStep1";
import { emptyScope } from "./buildHistoricalReplayScopeInternalStep1";

export async function buildHistoricalReplayScopeInternalStep2({
  executor,
  companyId,
  selectedSupplierIds,
}: Pick<
  Extract<Awaited<ReturnType<typeof buildHistoricalReplayScopeInternalStep1>>, { done: false }>,
  "executor" | "companyId" | "selectedSupplierIds"
>) {
  const fullPreview = await previewHistoricalCostReplayWithExecutor(executor, companyId);
  const safeSupplierRows = fullPreview.supplierRows.filter(
    (supplier) => supplier.safeToRepair && selectedSupplierIds.has(supplier.supplierId)
  );
  const safeSupplierIds = new Set(safeSupplierRows.map((supplier) => supplier.supplierId));
  if (safeSupplierIds.size === 0)
    return {
      done: true as const,
      value: { ...emptyScope(), _fullPreview: fullPreview } satisfies Awaited<Promise<ReplayScopeInternal>>,
    };

  const { sourceInfos, batchInfoMap } = await buildBatchConsumptionEvents(executor, companyId, safeSupplierIds);
  const previewSourceById = new Map(fullPreview.sourceRows.map((source) => [source.sourceId, source]));
  const expectedRates = new Map<string, number>();
  for (const source of sourceInfos) {
    if (source.pricingBasis !== "SUPPLIER_LOCKED_RATE" || source.supplierId == null) continue;
    const previewSource = previewSourceById.get(source.sourceId);
    expectedRates.set(
      `${source.supplierId}:${source.batchId}`,
      previewSource?.expectedHistoricalCostPerKg ?? source.storedCostPerKg
    );
  }
  return {
    done: false as const,
    fullPreview,
    safeSupplierRows,
    safeSupplierIds,
    sourceInfos,
    batchInfoMap,
    expectedRates,
  };
}
