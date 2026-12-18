import { type SmartTransferForecastPreviewLine } from "./smartTransferForecasting";
import type { SmartTransferPreviewOptions, SmartTransferSourceTotal } from "./smartTransferAllocation";
import { roundNumber } from "../shared/smartTransferPerformance";
import {
  allocateWithMinimumSplits,
  buildSourceReason,
  calculateReserveDays,
  calculateReserveQty,
  calculateSourceSales,
  calculateSourceScore,
  parseQuantity,
  wholeNonNegative,
  type SmartTransferSourceOptimizedLine,
  type SmartTransferSourceOptimizedResult,
  type SourceCandidate,
} from "./calculateSourceSales";
import { loadSourceOptimizationInputs } from "./loadSourceOptimizationInputs";
export type {
  SmartTransferSourceOptimizationFields,
  SmartTransferSourceOptimizedLine,
  SmartTransferSourceOptimizedResult,
} from "./calculateSourceSales";

export async function buildSmartTransferSourceOptimizedPreview(
  companyId: number,
  sourceLocationIds: number[],
  destinationLocationId: number,
  targetQuantity: number,
  options: SmartTransferPreviewOptions = {}
): Promise<SmartTransferSourceOptimizedResult> {
  const sourceOptimizationInputs = await loadSourceOptimizationInputs(
    companyId,
    sourceLocationIds,
    destinationLocationId,
    targetQuantity,
    options
  );
  if (sourceOptimizationInputs.done) return sourceOptimizationInputs.value;
  const {
    base,
    sevenDayStart,
    thirtyDayStart,
    sourceNameById,
    sourceInventoryRows,
    sourceSalesRows,
    pendingRows,
    routeRows,
  } = sourceOptimizationInputs;

  const salesBySourceItem = new Map<string, Array<{ date: string; quantity: number }>>();
  const buildCommitmentIndex = () => {
    for (const row of sourceSalesRows) {
      if (!row.locationId) continue;
      const key = `${row.stockItemId}:${row.locationId}`;
      const list = salesBySourceItem.get(key) ?? [];
      list.push({ date: row.voucherDate, quantity: parseQuantity(row.quantity) });
      salesBySourceItem.set(key, list);
    }

    const pendingBySourceItem = new Map<string, number>();
    for (const row of pendingRows) {
      const sourceLocationId = Number(row.sourceLocationId);
      if (!Number.isInteger(sourceLocationId)) continue;
      const key = `${row.stockItemId}:${sourceLocationId}`;
      pendingBySourceItem.set(key, (pendingBySourceItem.get(key) ?? 0) + parseQuantity(row.quantity));
    }

    const routeBySourceItem = new Map<string, { transferIds: Set<number>; quantity: number }>();
    for (const row of routeRows) {
      const sourceLocationId = Number(row.sourceLocationId);
      if (!Number.isInteger(sourceLocationId)) continue;
      const key = `${row.stockItemId}:${sourceLocationId}`;
      const current = routeBySourceItem.get(key) ?? { transferIds: new Set<number>(), quantity: 0 };
      current.transferIds.add(row.transferId);
      current.quantity += parseQuantity(row.quantity);
      routeBySourceItem.set(key, current);
    }
    return { pendingBySourceItem, routeBySourceItem };
  };
  const { pendingBySourceItem, routeBySourceItem } = buildCommitmentIndex();

  const itemTotalById = new Map<number, number>();
  const representativeById = new Map<number, SmartTransferForecastPreviewLine>();
  for (const line of base.lines) {
    itemTotalById.set(line.stockItemId, (itemTotalById.get(line.stockItemId) ?? 0) + line.suggestedQuantity);
    if (!representativeById.has(line.stockItemId)) representativeById.set(line.stockItemId, line);
  }

  const sourceCandidatesByItem = new Map<number, SourceCandidate[]>();
  for (const row of sourceInventoryRows) {
    const itemTotal = itemTotalById.get(row.stockItemId) ?? 0;
    if (itemTotal <= 0) continue;
    const sourceLocationId = row.locationId;
    const key = `${row.stockItemId}:${sourceLocationId}`;
    const currentStock = wholeNonNegative(parseQuantity(row.quantity));
    if (currentStock <= 0) continue;
    const sales = calculateSourceSales(salesBySourceItem.get(key) ?? [], sevenDayStart, thirtyDayStart);
    const reserveDays = calculateReserveDays(sales, base.targetCoverageDays);
    const dynamicReserveQty = calculateReserveQty(currentStock, sales, reserveDays);
    const pendingCommitmentQty = wholeNonNegative(pendingBySourceItem.get(key) ?? 0);
    const stockAfterCommitments = Math.max(0, currentStock - pendingCommitmentQty);
    const availableQty = Math.max(0, stockAfterCommitments - dynamicReserveQty);
    if (availableQty <= 0) continue;
    const route = routeBySourceItem.get(key);
    const rankSourceCandidates = () => {
      const coverageDaysAfterCommitments = sales.forecastRate > 0 ? stockAfterCommitments / sales.forecastRate : null;
      const canCoverWholeItem = availableQty >= itemTotal;
      const selectionScore = calculateSourceScore({
        currentStock,
        availableQty,
        pendingCommitmentQty,
        forecastRate: sales.forecastRate,
        coverageDaysAfterCommitments,
        historicalRouteCount: route?.transferIds.size ?? 0,
        historicalRouteQty: route?.quantity ?? 0,
        itemTotal,
      });

      const candidateWithoutReason: Omit<SourceCandidate, "rank" | "selectionReason"> = {
        stockItemId: row.stockItemId,
        sourceLocationId,
        sourceLocationName: sourceNameById.get(sourceLocationId) ?? `Location #${sourceLocationId}`,
        currentStock,
        averageRate: roundNumber(parseQuantity(row.averageRate), 2),
        sales,
        reserveDays,
        dynamicReserveQty,
        pendingCommitmentQty,
        availableQty,
        coverageDaysAfterCommitments:
          coverageDaysAfterCommitments === null ? null : roundNumber(coverageDaysAfterCommitments, 1),
        historicalRouteCount: route?.transferIds.size ?? 0,
        historicalRouteQty: roundNumber(route?.quantity ?? 0, 3),
        canCoverWholeItem,
        selectionScore,
      };
      const list = sourceCandidatesByItem.get(row.stockItemId) ?? [];
      return { list, candidateWithoutReason };
    };
    const { list, candidateWithoutReason } = rankSourceCandidates();
    list.push({
      ...candidateWithoutReason,
      rank: 0,
      selectionReason: buildSourceReason(candidateWithoutReason),
    });
    sourceCandidatesByItem.set(row.stockItemId, list);
  }

  const lines: SmartTransferSourceOptimizedLine[] = [];
  let avoidedSplits = 0;
  const pendingKeysUsed = new Set<string>();
  const updatePendingKeysUsed = () => {
    for (const [stockItemId, itemTotal] of itemTotalById.entries()) {
    const representative = representativeById.get(stockItemId);
    if (!representative) continue;
    const sources = getSources(sourceCandidatesByItem, stockItemId);

    if (sources.length === 0) continue;
    const previousSplitCount = base.lines.filter((line) => line.stockItemId === stockItemId).length;
    const allocations = allocateWithMinimumSplits(sources, itemTotal);
    if (previousSplitCount > allocations.size) avoidedSplits += previousSplitCount - allocations.size;

    for (const source of sources) {
      const suggestedQuantity = allocations.get(source.sourceLocationId) ?? 0;
      if (suggestedQuantity <= 0) continue;
      pendingKeysUsed.add(`${stockItemId}:${source.sourceLocationId}`);
      lines.push({
        ...representative,
        sourceLocationId: source.sourceLocationId,
        sourceLocationName: source.sourceLocationName,
        availableAtSource: source.availableQty,
        sourceCurrentStock: source.currentStock,
        sourceReserveQty: source.dynamicReserveQty + source.pendingCommitmentQty,
        sourceAverageRate: source.averageRate,
        suggestedQuantity,
        itemSuggestedTotal: itemTotal,
        reason: `${representative.reason} Phase 2 source choice: ${source.selectionReason}`,
        sourceForecastDailyRate: source.sales.forecastRate,
        sourceReserveDays: source.reserveDays,
        sourceDynamicReserveQty: source.dynamicReserveQty,
        sourcePendingCommitmentQty: source.pendingCommitmentQty,
        sourceCoverageDaysAfterCommitments: source.coverageDaysAfterCommitments,
        sourceHistoricalRouteCount: source.historicalRouteCount,
        sourceHistoricalRouteQty: source.historicalRouteQty,
        sourceCanCoverWholeItem: source.canCoverWholeItem,
        sourceSelectionScore: source.selectionScore,
        sourceRank: source.rank,
        sourceSelectionReason: source.selectionReason,
      });
    }
  }
  };
  updatePendingKeysUsed();

  lines.sort(
    (a, b) =>
      b.itemScore - a.itemScore ||
      b.sourceSelectionScore - a.sourceSelectionScore ||
      a.stockItemName.localeCompare(b.stockItemName) ||
      a.sourceRank - b.sourceRank
  );

  const achievedQuantity = lines.reduce((sum, line) => sum + line.suggestedQuantity, 0);
  const shortfallQuantity = Math.max(0, base.targetQuantity - achievedQuantity);
  const { pendingCommitmentTotal, totalsBySource } = summarizePendingCommitments(
    lines,
    pendingKeysUsed,
    pendingBySourceItem
  );
  const warnings = base.warnings.filter((warning) => !/source stock after reserve was insufficient/i.test(warning));
  recordShortfall(shortfallQuantity, warnings, pendingCommitmentTotal, avoidedSplits);

  return {
    ...base,
    sourceOptimizationVersion: 2,
    achievedQuantity,
    shortfallQuantity,
    shortfall: shortfallQuantity > 0,
    lines,
    totalsBySource,
    warnings,
    summary: `Phase 2 optimized ${achievedQuantity} of ${base.targetQuantity} unit(s) using dynamic source reserves, pending commitments, overstock, route history and minimum-split source selection.`,
  };
}

function recordShortfall(
  shortfallQuantity: number,
  warnings: string[],
  pendingCommitmentTotal: number,
  avoidedSplits: number
) {
  if (shortfallQuantity > 0) {
    warnings.push(
      `Phase 2 is short by ${shortfallQuantity} whole unit(s) after dynamic local reserves and unposted transfer commitments were protected.`
    );
  }
  if (pendingCommitmentTotal > 0) {
    warnings.push(
      `${pendingCommitmentTotal} unposted committed unit(s) were deducted from the selected source/item balances before allocation.`
    );
  }
  if (avoidedSplits > 0) {
    warnings.push(
      `Phase 2 removed ${avoidedSplits} unnecessary source split(s) by preferring sources that could fulfill whole item quantities.`
    );
  }
}

function summarizePendingCommitments(
  lines: SmartTransferSourceOptimizedLine[],
  pendingKeysUsed: Set<string>,
  pendingBySourceItem: Map<string, number>
) {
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

  const pendingCommitmentTotal = Array.from(pendingKeysUsed).reduce(
    (sum, key) => sum + wholeNonNegative(pendingBySourceItem.get(key) ?? 0),
    0
  );
  return { pendingCommitmentTotal, totalsBySource };
}

function getSources(sourceCandidatesByItem: Map<number, SourceCandidate[]>, stockItemId: number) {
  return (sourceCandidatesByItem.get(stockItemId) ?? [])
    .sort(
      (a, b) =>
        b.selectionScore - a.selectionScore ||
        Number(b.canCoverWholeItem) - Number(a.canCoverWholeItem) ||
        b.availableQty - a.availableQty ||
        a.sourceLocationName.localeCompare(b.sourceLocationName)
    )
    .map((source, index) => ({ ...source, rank: index + 1 }));
}
