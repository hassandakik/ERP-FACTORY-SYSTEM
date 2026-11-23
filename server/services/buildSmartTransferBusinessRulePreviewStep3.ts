// Extracted from ./buildSmartTransferBusinessRulePreview.ts
import { clamp, type BusinessItem } from "./smartTransferBusinessRulesAllocateWithSharedCaps";
import type { buildSmartTransferBusinessRulePreviewStep1 } from "./buildSmartTransferBusinessRulePreviewStep1";
import type { buildSmartTransferBusinessRulePreviewStep2 } from "./buildSmartTransferBusinessRulePreviewStep2";

export function buildSmartTransferBusinessRulePreviewStep3({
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
}: Pick<
  Extract<Awaited<ReturnType<typeof buildSmartTransferBusinessRulePreviewStep1>>, { done: false }>,
  | "rawItems"
  | "requestedTarget"
  | "maxItemSharePct"
  | "maxCategorySharePct"
  | "maxStockGroupSharePct"
  | "priorityCategoryIds"
  | "priorityStockGroupIds"
  | "preserveDestinationMix"
> &
  Pick<
    ReturnType<typeof buildSmartTransferBusinessRulePreviewStep2>,
    "uniqueCategoryKeys" | "categoryTargets" | "stockGroupTargets"
  >) {
  const uniqueGroupKeys = new Set(rawItems.map((item) => item.stockGroupKey));
  const itemShareCap = rawItems.length <= 1 ? requestedTarget : Math.ceil((requestedTarget * maxItemSharePct) / 100);
  const categoryShareCap =
    uniqueCategoryKeys.size <= 1 ? requestedTarget : Math.ceil((requestedTarget * maxCategorySharePct) / 100);
  const stockGroupShareCap =
    uniqueGroupKeys.size <= 1 ? requestedTarget : Math.ceil((requestedTarget * maxStockGroupSharePct) / 100);

  const priorityCategorySet = new Set(priorityCategoryIds);
  const priorityStockGroupSet = new Set(priorityStockGroupIds);
  const items: BusinessItem[] = rawItems.map((item) => {
    const categoryTargetShare = categoryTargets.shareByKey.get(item.categoryKey) ?? 0;
    const groupTargetShare = stockGroupTargets.shareByKey.get(item.stockGroupKey) ?? 0;
    const priorityBoost =
      (priorityCategorySet.has(item.categoryKey) ? 12 : 0) + (priorityStockGroupSet.has(item.stockGroupKey) ? 12 : 0);
    const businessPriorityScore = Math.round(
      clamp(item.representative.itemScore + categoryTargetShare * 12 + groupTargetShare * 10 + priorityBoost, 0, 100)
    );
    const mixMultiplier = preserveDestinationMix ? 0.75 + categoryTargetShare + groupTargetShare : 1;
    const weight =
      Math.max(1, businessPriorityScore) * Math.max(1, item.representative.forecastDailyRate * 10) * mixMultiplier;

    return {
      ...item,
      itemCap: Math.min(item.capacity, Math.max(1, itemShareCap)),
      weight,
      businessPriorityScore,
    };
  });
  return { uniqueGroupKeys, categoryShareCap, stockGroupShareCap, priorityCategorySet, priorityStockGroupSet, items };
}
