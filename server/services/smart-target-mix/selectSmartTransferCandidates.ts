import type { HistoricalTransferItemPerformance } from "./smartTransferHistoryAnalysisTypes";
import type { OtwStockResult } from "../stock-transfer-analysis/loadOtwStockByItemHelpers";
import type { SmartTransferSourceStock } from "./allocateWholeUnitsByWeight";
// Extracted from ./buildSmartTransferPreview.ts
import {
  classificationMultiplier,
  classificationPriority,
  confidenceForPerformance,
  wholeNonNegative,
  type SmartTransferExcludedItem,
  type SmartTransferItemCandidate,
} from "./allocateWholeUnitsByWeight";
import type { loadSmartTransferPreviewInputs } from "./loadSmartTransferPreviewInputs";

export function selectSmartTransferCandidates({
  stockGroupIds,
  categoryIds,
  history,
  itemMetaById,
  otwResult,
  sourceStocksByItem,
  targetCoverageDays,
  autoTarget,
  requestedTarget,
}: Pick<
  Extract<Awaited<ReturnType<typeof loadSmartTransferPreviewInputs>>, { done: false }>,
  | "stockGroupIds"
  | "categoryIds"
  | "history"
  | "itemMetaById"
  | "otwResult"
  | "sourceStocksByItem"
  | "targetCoverageDays"
  | "autoTarget"
  | "requestedTarget"
>) {
  const candidates: SmartTransferItemCandidate[] = [];
  const excludedItems: SmartTransferExcludedItem[] = [];
  const stockGroupFilter = new Set(stockGroupIds);
  const categoryFilter = new Set(categoryIds);

  for (const performance of history.items) {
    const meta = itemMetaById.get(performance.stockItemId);
    const { otwQty, sourceStocks } = resolveInboundAndSourceStock(otwResult, performance, sourceStocksByItem);
    const totalAvailable = sourceStocks.reduce((sum, source) => sum + source.availableQty, 0);

    const exclude = (reason: string) => {
      excludedItems.push({
        stockItemId: performance.stockItemId,
        stockItemName: meta?.name ?? performance.stockItemName,
        stockItemCode: meta?.code ?? performance.stockItemCode,
        classification: performance.classification,
        classificationLabel: performance.classificationLabel,
        destinationStock: performance.currentDestinationQty,
        otwQty,
        totalAvailableAcrossSources: totalAvailable,
        reason,
      });
    };

    if (!meta) {
      exclude("The stock item is inactive, deleted or unavailable in the current company.");
      continue;
    }
    if (stockGroupFilter.size > 0 && (!meta.stockGroupId || !stockGroupFilter.has(meta.stockGroupId))) {
      exclude("Excluded by the selected stock-group filter.");
      continue;
    }
    if (categoryFilter.size > 0 && (!meta.categoryId || !categoryFilter.has(meta.categoryId))) {
      exclude("Excluded by the selected category filter.");
      continue;
    }
    if (totalAvailable <= 0) {
      exclude(
        "No whole units remain across the selected sources (sources may be reserved for local sales or out of stock)."
      );
      continue;
    }
    if (performance.classification === "overstocked") {
      exclude("Destination stock is already high compared with recent sales.");
      continue;
    }
    if (performance.classification === "no_recent_sales") {
      exclude("No qualifying sales were recorded after the recent transfer order(s).");
      continue;
    }

    const effectiveDestinationStock = wholeNonNegative(performance.currentDestinationQty) + otwQty;
    const recentRate =
      performance.latestSalesPerDay > 0 ? performance.latestSalesPerDay : performance.averageSalesPerDay;
    const coverageNeed = Math.max(0, Math.ceil(recentRate * targetCoverageDays - effectiveDestinationStock));
    const calculatedNeed = calculateTransferNeed(performance, effectiveDestinationStock, coverageNeed);

    // If the destination already has enough stock to cover the target period AND
    // is actively selling the item, it's self-sufficient — skip it.
    const hasActiveSales = performance.latestSalesPerDay > 0.1;
    const coverageDaysRemaining = performance.estimatedDaysOfStockRemaining;
    if (hasActiveSales && coverageDaysRemaining !== null && coverageDaysRemaining >= targetCoverageDays) {
      exclude(`Destination has ${Math.floor(coverageDaysRemaining)} days of stock remaining and is actively selling.`);
      continue;
    }

    if (calculatedNeed <= 0) {
      exclude("Current destination stock and OTW already cover the calculated demand.");
      continue;
    }

    const allocationCapacity = Math.min(totalAvailable, wholeNonNegative(calculatedNeed));
    if (allocationCapacity <= 0) {
      exclude("No transferable whole-unit capacity remains for the calculated need.");
      continue;
    }

    const priority = classificationPriority(performance.classification);
    const performanceWeight = Math.max(1, 6 - priority);
    const weight = allocationCapacity * performanceWeight + Math.max(0, recentRate * targetCoverageDays);

    candidates.push({
      performance,
      stockItemName: meta.name,
      stockItemCode: meta.code,
      uom: meta.uom,
      stockGroupId: meta.stockGroupId,
      categoryId: meta.categoryId,
      sourceStocks,
      totalAvailable,
      otwQty,
      otwDetails: otwResult.otwDetailsByItem.get(performance.stockItemId) ?? [],
      effectiveDestinationStock,
      calculatedNeed: wholeNonNegative(calculatedNeed),
      allocationCapacity,
      weight,
      priority,
      confidence: confidenceForPerformance(performance),
    });
  }

  candidates.sort(
    (a, b) =>
      a.priority - b.priority ||
      b.performance.latestSalesPerDay - a.performance.latestSalesPerDay ||
      b.performance.overallSellThroughPercentage - a.performance.overallSellThroughPercentage ||
      a.stockItemName.localeCompare(b.stockItemName)
  );

  // Auto-target: when no explicit target was supplied, use the sum of each
  // candidate's calculated need so the order covers exactly what sales data
  // says the destination requires.
  if (autoTarget) {
    requestedTarget = candidates.reduce((sum, c) => sum + c.calculatedNeed, 0);
  }
  return { candidates, excludedItems, requestedTarget };
}

function calculateTransferNeed(
  performance: HistoricalTransferItemPerformance,
  effectiveDestinationStock: number,
  coverageNeed: number
) {
  const historicalReferenceQty =
    performance.newerTransferQty > 0 ? performance.newerTransferQty : performance.olderTransferQty;
  const historicalNeed = Math.max(
    0,
    Math.ceil(historicalReferenceQty * classificationMultiplier(performance.classification) - effectiveDestinationStock)
  );

  let calculatedNeed = Math.max(coverageNeed, historicalNeed);
  if (performance.classification === "slow_seller") {
    const lowCoverage =
      performance.estimatedDaysOfStockRemaining === null || performance.estimatedDaysOfStockRemaining < 14;
    calculatedNeed = lowCoverage ? coverageNeed : 0;
  }
  return calculatedNeed;
}

function resolveInboundAndSourceStock(
  otwResult: OtwStockResult,
  performance: HistoricalTransferItemPerformance,
  sourceStocksByItem: Map<number, SmartTransferSourceStock[]>
) {
  const otwQty = wholeNonNegative(otwResult.otwQtyByItem.get(performance.stockItemId) ?? 0);
  const sourceStocks = (sourceStocksByItem.get(performance.stockItemId) ?? [])
    .filter((source) => source.availableQty > 0)
    .sort(
      (a, b) =>
        b.availableQty - a.availableQty ||
        a.sourceLocationName.localeCompare(b.sourceLocationName) ||
        a.sourceLocationId - b.sourceLocationId
    );
  return { otwQty, sourceStocks };
}
