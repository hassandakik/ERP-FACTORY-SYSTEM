// Extracted from ./buildSmartTransferBusinessRulePreview.ts
import { roundNumber } from "../shared/smartTransferPerformance";
import {
  UNASSIGNED_KEY,
  allocateSourcesWithMinimumSplits,
  totalByBucket,
  type BusinessItem,
  type SmartTransferBusinessRuleLine,
} from "./smartTransferBusinessRulesAllocateWithSharedCaps";
import { mixReason } from "./smartTransferBusinessRulesMixReason";
import type { prepareBusinessRuleCandidateItems } from "./prepareBusinessRuleCandidateItems";
import type { loadBusinessRulePreviewInputs } from "./loadBusinessRulePreviewInputs";
import type { computeBusinessRuleShareTargets } from "./computeBusinessRuleShareTargets";
export function allocateBusinessRuleTransferLines(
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
  }: Pick<
    ReturnType<typeof prepareBusinessRuleCandidateItems>,
    "items" | "priorityCategorySet" | "priorityStockGroupSet"
  > &
    Pick<
      Extract<Awaited<ReturnType<typeof loadBusinessRulePreviewInputs>>, { done: false }>,
      "linesByItem" | "categoryNameById" | "stockGroupNameById" | "minItemQuantity"
    > &
    Pick<ReturnType<typeof computeBusinessRuleShareTargets>, "categoryTargets" | "stockGroupTargets">,
  allocations: Map<number, number>,
  itemsById: Map<number, BusinessItem>
) {
  const finalCategoryTotals = totalByBucket(allocations, itemsById, "category");
  const finalGroupTotals = totalByBucket(allocations, itemsById, "stockGroup");
  const finalAllocatedTarget = Array.from(allocations.values()).reduce((sum, quantity) => sum + quantity, 0);
  const lines: SmartTransferBusinessRuleLine[] = [];
  let sourceSplitsAvoided = 0;
  for (const item of items) {
    const itemQty = allocations.get(item.stockItemId) ?? 0;
    if (itemQty <= 0) continue;
    const sourceAllocations = allocateSourcesWithMinimumSplits(item.sources, itemQty);
    const previousSourceCount = linesByItem.get(item.stockItemId)?.length ?? 0;
    if (previousSourceCount > sourceAllocations.size)
      sourceSplitsAvoided += previousSourceCount - sourceAllocations.size;
    const categoryName = resolveCategoryName(item, categoryNameById);
    const stockGroupName = resolveStockGroupName(item, stockGroupNameById);
    const categoryTargetShare = categoryTargets.shareByKey.get(item.categoryKey) ?? 0;
    const groupTargetShare = stockGroupTargets.shareByKey.get(item.stockGroupKey) ?? 0;
    const categoryFinalShare = allocationShare(finalAllocatedTarget, finalCategoryTotals, item.categoryKey);
    const groupFinalShare = allocationShare(finalAllocatedTarget, finalGroupTotals, item.stockGroupKey);
    const adjustmentReason = mixReason({
      item,
      itemQty,
      categoryName,
      stockGroupName,
      categoryTargetShare,
      groupTargetShare,
      priorityCategory: priorityCategorySet.has(item.categoryKey),
      priorityGroup: priorityStockGroupSet.has(item.stockGroupKey),
      minItemQuantity,
    });
    for (const source of item.sources) {
      const suggestedQuantity = sourceAllocations.get(source.line.sourceLocationId) ?? 0;
      if (suggestedQuantity <= 0) continue;
      lines.push({
        ...source.line,
        suggestedQuantity,
        itemSuggestedTotal: itemQty,
        reason: `${source.line.reason} Phase 3 mix rule: ${adjustmentReason}`,
        categoryName,
        stockGroupName,
        businessPriorityScore: item.businessPriorityScore,
        itemBusinessCapQty: item.itemCap,
        categoryTargetSharePct: roundNumber(categoryTargetShare * 100, 2),
        stockGroupTargetSharePct: roundNumber(groupTargetShare * 100, 2),
        finalCategorySharePct: roundNumber(categoryFinalShare * 100, 2),
        finalStockGroupSharePct: roundNumber(groupFinalShare * 100, 2),
        mixAdjustmentReason: adjustmentReason,
      });
    }
  }

  lines.sort(
    (a, b) =>
      b.businessPriorityScore - a.businessPriorityScore ||
      b.itemScore - a.itemScore ||
      b.sourceSelectionScore - a.sourceSelectionScore ||
      a.stockItemName.localeCompare(b.stockItemName)
  );
  return { finalCategoryTotals, finalGroupTotals, lines, sourceSplitsAvoided };
}

function resolveCategoryName(item: BusinessItem, categoryNameById: Map<number, string>) {
  return item.categoryKey === UNASSIGNED_KEY
    ? "Unassigned category"
    : (categoryNameById.get(item.categoryKey) ?? `Category #${item.categoryKey}`);
}

function resolveStockGroupName(item: BusinessItem, stockGroupNameById: Map<number, string>) {
  return item.stockGroupKey === UNASSIGNED_KEY
    ? "Unassigned stock group"
    : (stockGroupNameById.get(item.stockGroupKey) ?? `Stock group #${item.stockGroupKey}`);
}

function allocationShare(target: number, totals: ReadonlyMap<number, number>, key: number) {
  return target > 0 ? (totals.get(key) ?? 0) / target : 0;
}
