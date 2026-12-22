import type { SmartTransferBusinessRuleLine } from "./smartTransferBusinessRulesAllocateWithSharedCapsTypes";
// Extracted from ./smartTransferBusinessRules.ts to keep that module under the source-size cap.
import type { SmartTransferSourceTotal } from "./smartTransferAllocation";
import { roundNumber } from "../shared/smartTransferPerformance";
import {
  UNASSIGNED_KEY,
  allocateWithSharedCaps,
  removeTinyItems,
  type SmartTransferBusinessRuleOptions,
  type SmartTransferBusinessRuleResult,
  type SmartTransferMixSummaryRow,
} from "./smartTransferBusinessRulesAllocateWithSharedCaps";
import { loadBusinessRulePreviewInputs } from "./loadBusinessRulePreviewInputs";
import { computeBusinessRuleShareTargets } from "./computeBusinessRuleShareTargets";
import { prepareBusinessRuleCandidateItems } from "./prepareBusinessRuleCandidateItems";
import { allocateBusinessRuleTransferLines } from "./allocateBusinessRuleTransferLines";

export async function buildSmartTransferBusinessRulePreview(
  companyId: number,
  sourceLocationIds: number[],
  destinationLocationId: number,
  targetQuantity: number,
  options: SmartTransferBusinessRuleOptions = {}
): Promise<SmartTransferBusinessRuleResult> {
  const businessRulePreviewInputs = await loadBusinessRulePreviewInputs(
    companyId,
    sourceLocationIds,
    destinationLocationId,
    targetQuantity,
    options
  );
  if (businessRulePreviewInputs.done) return businessRulePreviewInputs.value;
  const {
    base,
    requestedTarget,
    maxItemSharePct,
    maxCategorySharePct,
    maxStockGroupSharePct,
    preserveDestinationMix,
    priorityCategoryIds,
    priorityStockGroupIds,
    minItemQuantity,
    normalizedRules,
    categoryNameById,
    stockGroupNameById,
    linesByItem,
    rawItems,
  } = businessRulePreviewInputs;

  const businessRuleShareTargets = computeBusinessRuleShareTargets({ rawItems, preserveDestinationMix });
  const { categoryTargets, stockGroupTargets, uniqueCategoryKeys } = businessRuleShareTargets;
  const businessRuleCandidateItems = prepareBusinessRuleCandidateItems({
    rawItems,
    requestedTarget,
    maxItemSharePct,
    maxCategorySharePct,
    maxStockGroupSharePct,
    priorityCategoryIds,
    priorityStockGroupIds,
    preserveDestinationMix,
    uniqueCategoryKeys,
    categoryTargets,
    stockGroupTargets,
  });
  const { uniqueGroupKeys, categoryShareCap, stockGroupShareCap, priorityCategorySet, priorityStockGroupSet, items } =
    businessRuleCandidateItems;

  const itemsById = new Map(items.map((item) => [item.stockItemId, item]));
  const categoryCaps = new Map<number, number>();
  const stockGroupCaps = new Map<number, number>();
  const categoryTargetQty = new Map<number, number>();
  const stockGroupTargetQty = new Map<number, number>();
  for (const key of uniqueCategoryKeys) {
    categoryCaps.set(key, categoryShareCap);
    categoryTargetQty.set(key, Math.round(requestedTarget * (categoryTargets.shareByKey.get(key) ?? 0)));
  }
  for (const key of uniqueGroupKeys) {
    stockGroupCaps.set(key, stockGroupShareCap);
    stockGroupTargetQty.set(key, Math.round(requestedTarget * (stockGroupTargets.shareByKey.get(key) ?? 0)));
  }

  let allocations = allocateWithSharedCaps({
    items,
    requested: requestedTarget,
    categoryCaps,
    stockGroupCaps,
    categoryTargets: categoryTargetQty,
    stockGroupTargets: stockGroupTargetQty,
  });

  const strictTotal = Array.from(allocations.values()).reduce((sum, quantity) => sum + quantity, 0);
  let relaxedBucketCaps = false;
  let relaxedItemCaps = false;

  if (strictTotal < requestedTarget) {
    relaxedBucketCaps = true;
    allocations = allocateWithSharedCaps({
      items,
      requested: requestedTarget,
      allocations,
      categoryCaps,
      stockGroupCaps,
      categoryTargets: categoryTargetQty,
      stockGroupTargets: stockGroupTargetQty,
      relaxBucketCaps: true,
    });
  }

  const totalAfterBucketRelax = Array.from(allocations.values()).reduce((sum, quantity) => sum + quantity, 0);
  if (totalAfterBucketRelax < requestedTarget) {
    relaxedItemCaps = true;
    allocations = allocateWithSharedCaps({
      items,
      requested: requestedTarget,
      allocations,
      categoryCaps,
      stockGroupCaps,
      categoryTargets: categoryTargetQty,
      stockGroupTargets: stockGroupTargetQty,
      relaxBucketCaps: true,
      relaxItemCaps: true,
    });
  }

  const tinyResult = removeTinyItems(allocations, itemsById, minItemQuantity);
  allocations = tinyResult.allocations;

  removeTinyAllocations();

  const businessRuleTransferLines = allocateBusinessRuleTransferLines(
    {
      items,
      priorityCategorySet,
      priorityStockGroupSet,
      linesByItem,
      categoryNameById,
      stockGroupNameById,
      minItemQuantity,
      categoryTargets,
      stockGroupTargets,
    },
    allocations,
    itemsById
  );
  const { finalCategoryTotals, finalGroupTotals, lines, sourceSplitsAvoided } = businessRuleTransferLines;

  const achievedQuantity = lines.reduce((sum, line) => sum + line.suggestedQuantity, 0);
  const shortfallQuantity = Math.max(0, requestedTarget - achievedQuantity);
  const totalsMap = new Map<number, SmartTransferSourceTotal>();

  accumulateLineTotals(lines, totalsMap);
  const totalsBySource = Array.from(totalsMap.values()).sort(
    (a, b) => b.suggestedQuantity - a.suggestedQuantity || a.sourceLocationName.localeCompare(b.sourceLocationName)
  );

  const categoryMix: SmartTransferMixSummaryRow[] = Array.from(uniqueCategoryKeys)
    .map((key) => {
      const quantity = finalCategoryTotals.get(key) ?? 0;
      const targetShare = categoryTargets.shareByKey.get(key) ?? 0;
      return {
        id: key === UNASSIGNED_KEY ? null : key,
        name: key === UNASSIGNED_KEY ? "Unassigned category" : (categoryNameById.get(key) ?? `Category #${key}`),
        targetSharePct: roundNumber(targetShare * 100, 2),
        finalSharePct: roundNumber((quantity / Math.max(1, achievedQuantity)) * 100, 2),
        quantity,
        historicalSalesQty: roundNumber(categoryTargets.historicalQtyByKey.get(key) ?? 0, 3),
        capped: !relaxedBucketCaps && quantity >= (categoryCaps.get(key) ?? requestedTarget),
        priority: priorityCategorySet.has(key),
      };
    })
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));

  const stockGroupMix: SmartTransferMixSummaryRow[] = Array.from(uniqueGroupKeys)
    .map((key) => {
      const quantity = finalGroupTotals.get(key) ?? 0;
      const targetShare = stockGroupTargets.shareByKey.get(key) ?? 0;
      return {
        id: key === UNASSIGNED_KEY ? null : key,
        name:
          key === UNASSIGNED_KEY ? "Unassigned stock group" : (stockGroupNameById.get(key) ?? `Stock group #${key}`),
        targetSharePct: roundNumber(targetShare * 100, 2),
        finalSharePct: roundNumber((quantity / Math.max(1, achievedQuantity)) * 100, 2),
        quantity,
        historicalSalesQty: roundNumber(stockGroupTargets.historicalQtyByKey.get(key) ?? 0, 3),
        capped: !relaxedBucketCaps && quantity >= (stockGroupCaps.get(key) ?? requestedTarget),
        priority: priorityStockGroupSet.has(key),
      };
    })
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));

  const businessRulesApplied = [
    `Maximum ${maxItemSharePct}% per item`,
    `Maximum ${maxCategorySharePct}% per category while sufficient alternatives exist`,
    `Maximum ${maxStockGroupSharePct}% per stock group while sufficient alternatives exist`,
    `Minimum ${minItemQuantity} unit(s) for non-urgent suggested items`,
    preserveDestinationMix
      ? "Destination's 180-day proven sales mix used as the assortment target"
      : "Current forecast demand used as the assortment target",
  ];
  if (priorityCategoryIds.length > 0) businessRulesApplied.push("Priority-category boosts applied");
  if (priorityStockGroupIds.length > 0) businessRulesApplied.push("Priority stock-group boosts applied");

  const warnings = base.warnings.filter(
    (warning) => !/phase 2 is short by|removed .* unnecessary source split/i.test(warning)
  );
  if (relaxedBucketCaps) {
    warnings.push(
      "Phase 3 relaxed category/stock-group concentration caps because strict caps could not fill the requested target from the eligible assortment."
    );
  }
  if (relaxedItemCaps) {
    warnings.push(
      "Phase 3 relaxed the per-item concentration cap because the remaining eligible items could not fill the requested target."
    );
  }
  if (tinyResult.removedCount > 0) {
    warnings.push(
      `Phase 3 removed ${tinyResult.removedCount} non-urgent tiny item suggestion(s) below ${minItemQuantity} unit(s) and reallocated their quantity where possible.`
    );
  }
  if (sourceSplitsAvoided > 0) {
    warnings.push(
      `Phase 3 preserved minimum-split source allocation and avoided ${sourceSplitsAvoided} unnecessary source split(s) after mix balancing.`
    );
  }
  if (shortfallQuantity > 0) {
    warnings.push(
      `Phase 3 is short by ${shortfallQuantity} whole unit(s) because eligible item demand and protected source capacity were insufficient.`
    );
  }

  return {
    ...base,
    businessRulesVersion: 3,
    targetQuantity: requestedTarget,
    achievedQuantity,
    shortfallQuantity,
    shortfall: shortfallQuantity > 0,
    lines,
    totalsBySource,
    warnings,
    businessRules: normalizedRules,
    businessRulesApplied,
    categoryMix,
    stockGroupMix,
    summary: `Phase 3 balanced ${achievedQuantity} of ${requestedTarget} unit(s) across ${categoryMix.filter((row) => row.quantity > 0).length} category mix(es) and ${stockGroupMix.filter((row) => row.quantity > 0).length} stock-group mix(es), while preserving Phase 1 demand forecasting and Phase 2 source protection.`,
  };

  function removeTinyAllocations() {
    if (tinyResult.removedQty > 0) {
      allocations = allocateWithSharedCaps({
        items: items.filter(
          (item) =>
            (allocations.get(item.stockItemId) ?? 0) >= minItemQuantity ||
            item.representative.urgencyBand === "critical" ||
            item.representative.urgencyBand === "high"
        ),
        requested: requestedTarget,
        allocations,
        categoryCaps,
        stockGroupCaps,
        categoryTargets: categoryTargetQty,
        stockGroupTargets: stockGroupTargetQty,
        relaxBucketCaps: relaxedBucketCaps,
        relaxItemCaps: relaxedItemCaps,
      });
    }
  }
}

function accumulateLineTotals(
  lines: SmartTransferBusinessRuleLine[],
  totalsMap: Map<number, SmartTransferSourceTotal>
) {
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
}
