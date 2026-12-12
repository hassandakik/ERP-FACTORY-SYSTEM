// Extracted from ./buildSmartTransferBusinessRulePreview.ts
import { buildMixTargets } from "./smartTransferBusinessRulesAllocateWithSharedCaps";
import type { loadBusinessRulePreviewInputs } from "./loadBusinessRulePreviewInputs";

export function computeBusinessRuleShareTargets({
  rawItems,
  preserveDestinationMix,
}: Pick<
  Extract<Awaited<ReturnType<typeof loadBusinessRulePreviewInputs>>, { done: false }>,
  "rawItems" | "preserveDestinationMix"
>) {
  const categoryTargets = buildMixTargets(
    rawItems.map((item) => ({
      key: item.categoryKey,
      historicalSalesQty: item.historicalSalesQty,
      fallbackWeight: Math.max(1, item.representative.forecastDailyRate * 30),
    })),
    preserveDestinationMix
  );
  const stockGroupTargets = buildMixTargets(
    rawItems.map((item) => ({
      key: item.stockGroupKey,
      historicalSalesQty: item.historicalSalesQty,
      fallbackWeight: Math.max(1, item.representative.forecastDailyRate * 30),
    })),
    preserveDestinationMix
  );

  const uniqueCategoryKeys = new Set(rawItems.map((item) => item.categoryKey));
  return { categoryTargets, stockGroupTargets, uniqueCategoryKeys };
}
