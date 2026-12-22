// Extracted from ./smartTransferAllocation.ts to keep that module under the source-size cap.
import {
  allocateWholeUnitsByWeight,
  classificationPriority,
  type SmartTransferPreviewLine,
  type SmartTransferPreviewOptions,
  type SmartTransferPreviewResult,
  type SmartTransferSourceTotal,
} from "./allocateWholeUnitsByWeight";
import { buildLineReason } from "./smartTransferAllocationBuildLineReason";
import { loadSmartTransferPreviewInputs } from "./loadSmartTransferPreviewInputs";
import { selectSmartTransferCandidates } from "./selectSmartTransferCandidates";

/**
 * Build a fully read-only smart transfer preview from the last two completed
 * transfer orders, destination sales, live inventory and optional OTW stock.
 */
export async function buildSmartTransferPreview(
  companyId: number,
  sourceLocationIds: number[],
  destinationLocationId: number,
  targetQuantity: number,
  options: SmartTransferPreviewOptions = {}
): Promise<SmartTransferPreviewResult> {
  const smartTransferPreviewInputs = await loadSmartTransferPreviewInputs(
    targetQuantity,
    companyId,
    options,
    sourceLocationIds,
    destinationLocationId
  );
  if (smartTransferPreviewInputs.done) return smartTransferPreviewInputs.value;
  const {
    autoTarget,
    includeOtw,
    targetCoverageDays,
    stockGroupIds,
    categoryIds,
    history,
    warnings,
    otwResult,
    itemMetaById,
    sourceStocksByItem,
  } = smartTransferPreviewInputs;
  let { requestedTarget } = smartTransferPreviewInputs;

  const smartTransferCandidates = selectSmartTransferCandidates({
    stockGroupIds,
    categoryIds,
    history,
    itemMetaById,
    otwResult,
    sourceStocksByItem,
    targetCoverageDays,
    autoTarget,
    requestedTarget,
  });
  const { candidates, excludedItems } = smartTransferCandidates;
  requestedTarget = smartTransferCandidates.requestedTarget;

  // Fair-share cap: prevent a single item from consuming too large a share when
  // there are many candidates. Set at 3× proportional share to still allow
  // strong sellers to take significantly more than average while keeping some
  // balance. Items whose calculatedNeed is below the cap are naturally bounded
  // by that need, so in practice the cap only constrains runaway strong sellers.
  const resolveFairShareCap = () => candidates.length > 0 ? Math.ceil((requestedTarget / candidates.length) * 3) : requestedTarget;
  const fairShareCap = resolveFairShareCap();
  const itemAllocations = allocateWholeUnitsByWeight(
    candidates.map((candidate) => ({
      id: String(candidate.performance.stockItemId),
      capacity: Math.min(candidate.allocationCapacity, fairShareCap),
      weight: candidate.weight,
      priority: candidate.priority,
    })),
    requestedTarget
  );

  const lines: SmartTransferPreviewLine[] = [];
  for (const candidate of candidates) {
    const resolveItemSuggestedTotal = () => itemAllocations.get(String(candidate.performance.stockItemId)) ?? 0;
    const itemSuggestedTotal = resolveItemSuggestedTotal();
    if (itemSuggestedTotal <= 0) continue;
    const sourceAllocations = allocateWholeUnitsByWeight(
      candidate.sourceStocks.map((source) => ({
        id: String(source.sourceLocationId),
        capacity: source.availableQty,
        weight: source.availableQty,
        priority: 0,
      })),
      itemSuggestedTotal
    );
    for (const source of candidate.sourceStocks) {
      const resolveSuggestedQuantity = () => sourceAllocations.get(String(source.sourceLocationId)) ?? 0;
      const suggestedQuantity = resolveSuggestedQuantity();
      if (suggestedQuantity <= 0) continue;
      const perf = candidate.performance;
      lines.push({
        stockItemId: perf.stockItemId,
        stockItemName: candidate.stockItemName,
        stockItemCode: candidate.stockItemCode,
        uom: candidate.uom,
        stockGroupId: candidate.stockGroupId,
        categoryId: candidate.categoryId,
        sourceLocationId: source.sourceLocationId,
        sourceLocationName: source.sourceLocationName,
        availableAtSource: source.availableQty,
        sourceCurrentStock: source.currentStock,
        sourceReserveQty: source.reserveQty,
        sourceAverageRate: source.averageRate,
        destinationStock: perf.currentDestinationQty,
        otwQty: candidate.otwQty,
        effectiveDestinationStock: candidate.effectiveDestinationStock,
        olderTransferQty: perf.olderTransferQty,
        newerTransferQty: perf.newerTransferQty,
        salesAfterOlderTransfer: perf.salesAfterOlderTransfer,
        salesAfterNewerTransfer: perf.salesAfterNewerTransfer,
        totalSalesSinceOlderTransfer: perf.totalSalesSinceOlderTransfer,
        olderSellThroughPercentage: perf.olderSellThroughPercentage,
        newerSellThroughPercentage: perf.newerSellThroughPercentage,
        overallSellThroughPercentage: perf.overallSellThroughPercentage,
        averageSalesPerDay: perf.averageSalesPerDay,
        latestSalesPerDay: perf.latestSalesPerDay,
        estimatedDaysOfStockRemaining: perf.estimatedDaysOfStockRemaining,
        classification: perf.classification,
        classificationLabel: perf.classificationLabel,
        suggestedQuantity,
        itemSuggestedTotal,
        calculatedNeed: candidate.calculatedNeed,
        confidence: candidate.confidence,
        reason: buildLineReason(candidate, source, suggestedQuantity, itemSuggestedTotal),
      });
    }
  }

  lines.sort(
    (a, b) =>
      classificationPriority(a.classification) - classificationPriority(b.classification) ||
      b.latestSalesPerDay - a.latestSalesPerDay ||
      a.stockItemName.localeCompare(b.stockItemName) ||
      a.sourceLocationName.localeCompare(b.sourceLocationName)
  );

  const achievedQuantity = lines.reduce((sum, line) => sum + line.suggestedQuantity, 0);
  const shortfallQuantity = Math.max(0, requestedTarget - achievedQuantity);
  if (shortfallQuantity > 0) {
    warnings.push(
      `The preview is short by ${shortfallQuantity} whole unit(s) because suitable calculated demand or source stock was insufficient.`
    );
  }

  if (includeOtw) {
    const unknownOtwCount = candidates.reduce(
      (sum, candidate) => sum + candidate.otwDetails.filter((detail) => detail.matchType === "unknown").length,
      0
    );
    if (unknownOtwCount > 0) {
      warnings.push(
        `${unknownOtwCount} OTW item allocation(s) had no saved shop name and were conservatively counted toward destination stock.`
      );
    }
  }

  const totalsMap = new Map<number, SmartTransferSourceTotal>();
  for (const line of lines) {
    const current = totalsMap.get(line.sourceLocationId) ?? {
      sourceLocationId: line.sourceLocationId,
      sourceLocationName: line.sourceLocationName,
      suggestedQuantity: 0,
      lineCount: 0,
    };
    current.suggestedQuantity += line.suggestedQuantity;
    current.lineCount += 1;
    totalsMap.set(line.sourceLocationId, current);
  }
  const totalsBySource = Array.from(totalsMap.values()).sort(
    (a, b) => b.suggestedQuantity - a.suggestedQuantity || a.sourceLocationName.localeCompare(b.sourceLocationName)
  );

  return {
    readOnly: true,
    generatedAt: new Date().toISOString(),
    companyId,
    destinationLocationId,
    destinationLocationName: history.destinationLocationName,
    sourceLocationIds: history.selectedSourceLocationIds,
    sourceLocationNames: history.selectedSourceLocationNames,
    targetQuantity: requestedTarget,
    achievedQuantity,
    shortfallQuantity,
    shortfall: shortfallQuantity > 0,
    includeOtw,
    targetCoverageDays,
    stockGroupIds,
    categoryIds,
    lines,
    excludedItems,
    totalsBySource,
    history,
    warnings,
    summary: `Generated a read-only smart transfer preview for ${achievedQuantity} of ${requestedTarget} requested whole unit(s) to ${history.destinationLocationName} from ${history.selectedSourceLocationIds.length} selected source location(s).`,
  };
}
