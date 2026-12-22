import { validateAdjustments, collectSupplierEvents, indexReceipts, indexContainerRates } from "./supplierCostEvidence";

// Extracted from ./replay-preview.ts
import Decimal from "decimal.js";
import { getAuthoritativeSupplierRemainingKgWithExecutor } from "../../rawStockLockedRate";
import { type ReplayQueryExecutor, type ReplayContainerRow, type ReplaySourceRow, numeric } from "../types";
import { computeBatchCorrections, loadBaleCountsByBatch } from "./corrections";
import { buildAdjustmentEvents, buildBatchConsumptionEvents, buildReceiptEvents } from "./events";
import { SupplierTimelineResult, replaySupplierTimeline } from "./timeline";
import { computeCanonicalCosts, loadContainerUniverse } from "./universe-costs";

export async function loadHistoricalCostReplayPreviewFacts(executor: ReplayQueryExecutor, companyId: number) {
  const universe = await loadContainerUniverse(executor, companyId);
  const canonicals = await computeCanonicalCosts(executor, companyId, universe);
  const { canonicalRateByContainer, supplierIds } = indexContainerRates(canonicals);

  const loadSuppliers = async () => {
    let supplierRows: Array<{ id: number; name: string; currentRawMaterialCostPerKgUsd: string | null }> = [];
    if (supplierIds.size > 0) {
      const supplierResult = await executor.query<{
        id: number;
        name: string;
        currentRawMaterialCostPerKgUsd: string | null;
      }>(
        `SELECT id, name,
              current_raw_material_cost_per_kg_usd AS "currentRawMaterialCostPerKgUsd"
       FROM factory_suppliers
       WHERE company_id = $1 AND id = ANY($2)`,
        [companyId, [...supplierIds]]
      );
      supplierRows = supplierResult.rows;
    }
    return supplierRows;
  };
  const supplierRows = await loadSuppliers();
  const supplierMap = new Map(supplierRows.map((supplier) => [supplier.id, supplier]));

  const receiptEvents = await buildReceiptEvents(executor, companyId, canonicals);
  const { events: adjustmentEventsAll, unclassifiedCount: unclassifiedValuedAdjustments } = await buildAdjustmentEvents(
    executor,
    companyId
  );
  const {
    events: consumptionEvents,
    batchInfoMap,
    sourceInfos,
  } = await buildBatchConsumptionEvents(executor, companyId, supplierIds);

  // Count unresolved inventory supplier sources (non-BATCH sources with null inventorySupplierId).
  const unresolvedInventorySupplierSources = sourceInfos.filter(
    (s) => s.pricingBasis !== "BATCH" && s.pricingBasis !== "MANUAL_REVIEW" && s.inventorySupplierId == null
  ).length;

  // Build per-supplier sets of unclassified adjustments for blocking.
  const unclassifiedAdjustmentSupplierIds = new Set<number>(
    adjustmentEventsAll
      .filter((e) => e.kind === "ADD_ADJUSTMENT" && (e.costPerKgUsd ?? 0) > 0 && !e.valuationBasis)
      .map((e) => e.supplierId)
  );

  const { receiptsBySupplier, adjustmentsBySupplier, consumptionBySupplier } = indexReceipts(
    receiptEvents,
    adjustmentEventsAll,
    consumptionEvents
  );

  const timelineResults: SupplierTimelineResult[] = [];
  const collectBatchRates = async () => {
    const allExpectedRatesAtBatch = new Map<string, number>();
    for (const supplierId of supplierIds) {
      const supplier = supplierMap.get(supplierId);
      if (!supplier) continue;
      const allEvents = collectSupplierEvents(
        receiptsBySupplier,
        supplierId,
        adjustmentsBySupplier,
        consumptionBySupplier
      );
      if (allEvents.length === 0) continue;

      const authoritativeRemainingKg = await getAuthoritativeSupplierRemainingKgWithExecutor(
        executor,
        companyId,
        supplierId
      );
      const timeline = await replaySupplierTimeline(
        companyId,
        supplierId,
        supplier.name,
        numeric(supplier.currentRawMaterialCostPerKgUsd),
        allEvents,
        authoritativeRemainingKg
      );
      // Block suppliers with unclassified valued adjustments.
      validateAdjustments(
        unclassifiedAdjustmentSupplierIds,
        supplierId,
        timeline,
        timelineResults,
        allExpectedRatesAtBatch
      );
    }
    return allExpectedRatesAtBatch;
  };
  const allExpectedRatesAtBatch = await collectBatchRates();

  const { corrections: batchCorrections } = computeBatchCorrections(
    batchInfoMap,
    sourceInfos,
    allExpectedRatesAtBatch,
    canonicalRateByContainer
  );
  const correctionByBatch = new Map(batchCorrections.map((correction) => [correction.batchId, correction]));
  const correctedBatchIds = batchCorrections.map((correction) => correction.batchId);
  const baleCounts = await loadBaleCountsByBatch(executor, companyId, correctedBatchIds);

  const containerRows: ReplayContainerRow[] = canonicals.map((canonical) => ({
    containerId: canonical.universe.container.id,
    containerNumber: canonical.universe.container.containerNumber,
    status: canonical.universe.container.status,
    supplierId: canonical.universe.container.supplierId ?? null,
    eventDate: canonical.universe.offloadDate,
    storedCostPerKgUsd: canonical.storedCostPerKgUsd,
    canonicalCostPerKgUsd: canonical.canonicalCostPerKgUsd,
    storedTotalUsd: canonical.storedTotalUsd,
    canonicalTotalUsd: canonical.canonicalTotalUsd,
    fxUnresolved: canonical.fxUnresolved,
    safeToRepair: canonical.safeToRepair,
    reason: canonical.reason,
    scanReason: canonical.universe.scanReason,
  }));

  const sourceRows: ReplaySourceRow[] = [];
  const reviewSource = (source: (typeof sourceInfos)[number]) => {
    if (source.pricingBasis === "MANUAL_REVIEW") return;
    let expectedCost = source.storedCostPerKg;
    let safeToRepair = true;
    let reason: string | null = null;

    const usesSupplierPricing = () => source.pricingBasis === "SUPPLIER_LOCKED_RATE" && source.supplierId != null;
    if (usesSupplierPricing()) {
      const resolveExpectedRate = () => {
        const expected = allExpectedRatesAtBatch.get(`${source.supplierId}:${source.batchId}`);
        if (expected == null) {
          safeToRepair = false;
          reason = "SUPPLIER_TIMELINE_UNAVAILABLE";
        } else {
          expectedCost = expected;
          const timeline = timelineResults.find((item) => item.supplierId === source.supplierId);
          if (timeline && !timeline.safeToRepair) {
            safeToRepair = false;
            reason = timeline.reasons[0] ?? "TIMELINE_NOT_SAFE";
          }
        }
      };
      resolveExpectedRate();
    } else if (source.pricingBasis === "CONTAINER_DIRECT" && source.containerId != null) {
      const resolveCanonicalRate = (containerId: number) => {
        const expected = canonicalRateByContainer.get(containerId);
        if (expected == null) {
          safeToRepair = false;
          reason = "UNRESOLVED_FX";
        } else {
          expectedCost = expected;
        }
      };
      resolveCanonicalRate(source.containerId);
    } else if (source.pricingBasis === "BATCH" && source.sourceBatchId != null) {
      const applyCorrection = (sourceBatchId: number) => {
        expectedCost = correctionByBatch.get(sourceBatchId)?.expectedCostPerKg ?? source.storedCostPerKg;
      };
      applyCorrection(source.sourceBatchId);
    } else {
      return;
    }

    if (Math.abs(expectedCost - source.storedCostPerKg) < 0.000001) return;
    sourceRows.push({
      sourceId: source.sourceId,
      batchId: source.batchId,
      batchCode: source.batchCode,
      batchDate: source.batchDate,
      supplierId: source.supplierId,
      containerId: source.containerId,
      pricingBasis: source.pricingBasis,
      storedCostPerKg: source.storedCostPerKg,
      expectedHistoricalCostPerKg: expectedCost,
      storedTotalCost: source.storedTotalCost,
      expectedTotalCost: new Decimal(source.weightKg).times(expectedCost).toDecimalPlaces(6).toNumber(),
      weightKg: source.weightKg,
      safeToRepair,
      reason,
    });
  };
  for (const source of sourceInfos) reviewSource(source);
  return {
    universe,
    canonicals,
    supplierIds,
    unclassifiedValuedAdjustments,
    sourceInfos,
    unresolvedInventorySupplierSources,
    timelineResults,
    batchCorrections,
    correctedBatchIds,
    baleCounts,
    containerRows,
    sourceRows,
  };
}
