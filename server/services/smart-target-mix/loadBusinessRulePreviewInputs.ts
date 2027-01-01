// Extracted from ./buildSmartTransferBusinessRulePreview.ts
import { businessToday } from "../../lib/dateUtils";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../../db";
import { salesItems, stockCategories, stockGroups, vouchers } from "@shared/schema";
import {
  buildSmartTransferSourceOptimizedPreview,
  type SmartTransferSourceOptimizedLine,
} from "./smartTransferSourceOptimization";
import {
  UNASSIGNED_KEY,
  automaticMinimumItemQty,
  isoDaysAgo,
  normalizeShare,
  parseQuantity,
  uniquePositiveIds,
  wholeNonNegative,
  type SmartTransferBusinessRuleOptions,
  type SmartTransferBusinessRuleResult,
  type SourceOption,
} from "./smartTransferBusinessRulesAllocateWithSharedCaps";

function groupLinesByItem(lines: SmartTransferSourceOptimizedLine[]) {
  const linesByItem = new Map<number, SmartTransferSourceOptimizedLine[]>();
  for (const line of lines) {
    const list = linesByItem.get(line.stockItemId) ?? [];
    list.push(line);
    linesByItem.set(line.stockItemId, list);
  }
  return linesByItem;
}

export async function loadBusinessRulePreviewInputs(
  companyId: number,
  sourceLocationIds: number[],
  destinationLocationId: number,
  targetQuantity: number,
  options: SmartTransferBusinessRuleOptions
) {
  const base = await buildSmartTransferSourceOptimizedPreview(
    companyId,
    sourceLocationIds,
    destinationLocationId,
    targetQuantity,
    options
  );

  const requestedTarget = wholeNonNegative(base.targetQuantity);
  const maxItemSharePct = normalizeShare(options.maxItemSharePct, 30, 5);
  const maxCategorySharePct = normalizeShare(options.maxCategorySharePct, 65, 10);
  const maxStockGroupSharePct = normalizeShare(options.maxStockGroupSharePct, 55, 10);
  const preserveDestinationMix = options.preserveDestinationMix !== false;
  const priorityCategoryIds = uniquePositiveIds(options.priorityCategoryIds);
  const priorityStockGroupIds = uniquePositiveIds(options.priorityStockGroupIds);
  const resolveMinItemQuantity = () =>
    options.minItemQuantity && options.minItemQuantity > 0
      ? wholeNonNegative(options.minItemQuantity)
      : automaticMinimumItemQty(requestedTarget);
  const minItemQuantity = resolveMinItemQuantity();
  const normalizedRules = {
    maxItemSharePct,
    maxCategorySharePct,
    maxStockGroupSharePct,
    minItemQuantity,
    preserveDestinationMix,
    priorityCategoryIds,
    priorityStockGroupIds,
  };
  const matchesRequestedTarget = () => base.lines.length === 0 || requestedTarget <= 0;
  if (matchesRequestedTarget()) {
    return {
      done: true as const,
      value: {
        ...base,
        businessRulesVersion: 3,
        lines: [],
        businessRules: normalizedRules,
        businessRulesApplied: [],
        categoryMix: [],
        stockGroupMix: [],
        summary: `${base.summary} Phase 3 had no quantities to balance.`,
      } satisfies Awaited<Promise<SmartTransferBusinessRuleResult>>,
    };
  }

  const asOfDate = options.asOfDate ?? businessToday();
  const salesStart = isoDaysAgo(asOfDate, 179);
  const stockItemIds = Array.from(new Set(base.lines.map((line) => line.stockItemId)));
  const categoryIds = Array.from(
    new Set(
      base.lines.map((line) => line.categoryId).filter((id): id is number => Number.isInteger(id) && Number(id) > 0)
    )
  );
  const stockGroupIds = Array.from(
    new Set(
      base.lines.map((line) => line.stockGroupId).filter((id): id is number => Number.isInteger(id) && Number(id) > 0)
    )
  );
  const resolvePromiseAllSelectStock = () =>
    Promise.all([
      db
        .select({
          stockItemId: salesItems.stockItemId,
          quantity: salesItems.quantity,
        })
        .from(salesItems)
        .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
        .where(
          and(
            eq(vouchers.companyId, companyId),
            eq(vouchers.voucherType, "Sales"),
            eq(vouchers.optional, false),
            isNull(vouchers.deletedAt),
            eq(vouchers.locationId, destinationLocationId),
            inArray(salesItems.stockItemId, stockItemIds),
            gte(vouchers.voucherDate, salesStart),
            lte(vouchers.voucherDate, asOfDate)
          )
        ),
      categoryIds.length > 0
        ? db
            .select({ id: stockCategories.id, name: stockCategories.name })
            .from(stockCategories)
            .where(and(eq(stockCategories.companyId, companyId), inArray(stockCategories.id, categoryIds)))
        : Promise.resolve([]),
      stockGroupIds.length > 0
        ? db
            .select({ id: stockGroups.id, name: stockGroups.name })
            .from(stockGroups)
            .where(
              and(
                eq(stockGroups.companyId, companyId),
                isNull(stockGroups.deletedAt),
                inArray(stockGroups.id, stockGroupIds)
              )
            )
        : Promise.resolve([]),
    ]);
  const [salesRows, categoryRows, stockGroupRows] = await resolvePromiseAllSelectStock();

  const salesByItem = new Map<number, number>();
  for (const row of salesRows) {
    salesByItem.set(row.stockItemId, (salesByItem.get(row.stockItemId) ?? 0) + parseQuantity(row.quantity));
  }
  const categoryNameById = new Map(categoryRows.map((row) => [row.id, row.name]));
  const stockGroupNameById = new Map(stockGroupRows.map((row) => [row.id, row.name]));

  const linesByItem = groupLinesByItem(base.lines);

  const rawItems: Array<{
    stockItemId: number;
    representative: SmartTransferSourceOptimizedLine;
    sources: SourceOption[];
    capacity: number;
    categoryKey: number;
    stockGroupKey: number;
    historicalSalesQty: number;
  }> = [];

  for (const [stockItemId, itemLines] of linesByItem.entries()) {
    const representative = itemLines[0];
    const sourceById = new Map<number, SourceOption>();
    for (const line of itemLines) {
      const existing = sourceById.get(line.sourceLocationId);
      const capacity = wholeNonNegative(line.availableAtSource);
      if (!existing || capacity > existing.capacity) sourceById.set(line.sourceLocationId, { line, capacity });
    }
    const sources = Array.from(sourceById.values());
    const totalSourceCapacity = sources.reduce((sum, source) => sum + source.capacity, 0);
    const capacity = Math.min(totalSourceCapacity, wholeNonNegative(representative.calculatedNeed));
    if (capacity <= 0) continue;
    const buildRawItemsEntry = () => ({
      stockItemId,
      representative,
      sources,
      capacity,
      categoryKey: representative.categoryId ?? UNASSIGNED_KEY,
      stockGroupKey: representative.stockGroupId ?? UNASSIGNED_KEY,
      historicalSalesQty: salesByItem.get(stockItemId) ?? 0,
    });
    rawItems.push(buildRawItemsEntry());
  }
  return {
    done: false as const,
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
  };
}
