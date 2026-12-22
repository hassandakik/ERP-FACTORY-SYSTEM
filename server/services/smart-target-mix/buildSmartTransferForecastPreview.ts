// Extracted from ./smartTransferForecasting.ts to keep that module under the source-size cap.
import {
  allocateWholeUnitsByWeight,
  type SmartTransferPreviewOptions,
  type SmartTransferSourceTotal,
} from "./smartTransferAllocation";
import { roundNumber } from "../shared/smartTransferPerformance";
import {
  accelerationScore,
  clamp,
  historicalSellThroughScore,
  otwTimingRiskScore,
  sourceAvailabilityScore,
  stockoutUrgencyScore,
  wholeNonNegative,
  type ForecastCandidate,
  type SmartTransferForecastPreviewLine,
  type SmartTransferForecastPreviewResult,
  type SmartTransferScoreBreakdown,
} from "./calculateWeightedForecastRate";
import {
  assortmentStrengthScore,
  buildForecastReason,
  dataQualityScore,
  urgencyBand,
} from "./smartTransferForecastingBuildForecastReason";
import { loadForecastPreviewBaseline } from "./loadForecastPreviewBaseline";

/**
 * Phase 1 forecasting layer for the smart transfer generator.
 *
 * It preserves the existing read-only preview and stock-safety rules, then
 * re-ranks and reallocates its qualifying candidates using:
 * - weighted 7/30/90-day destination sales,
 * - recent acceleration/decline,
 * - days-to-stockout urgency,
 * - ETA/shop-reliability-weighted OTW,
 * - historical sell-through and current source availability.
 *
 * It never creates vouchers, reserves stock, posts accounting entries or moves inventory.
 */
export async function buildSmartTransferForecastPreview(
  companyId: number,
  sourceLocationIds: number[],
  destinationLocationId: number,
  targetQuantity: number,
  options: SmartTransferPreviewOptions = {}
): Promise<SmartTransferForecastPreviewResult> {
  const forecastPreviewBaseline = await loadForecastPreviewBaseline(
    targetQuantity,
    companyId,
    sourceLocationIds,
    destinationLocationId,
    options
  );
  if (forecastPreviewBaseline.done) return forecastPreviewBaseline.value;
  const { autoTarget, base, targetCoverageDays, preliminary } = forecastPreviewBaseline;

  const maxForecastRate = Math.max(0.001, ...preliminary.map((candidate) => candidate.sales.forecastRate));
  const candidates: ForecastCandidate[] = preliminary.map((candidate) => {
    const demandScore = Math.round(20 * Math.sqrt(candidate.sales.forecastRate / maxForecastRate));
    const scoreBreakdown: SmartTransferScoreBreakdown = {
      stockoutUrgency: stockoutUrgencyScore(candidate.daysUntilStockout, targetCoverageDays),
      forecastDemand: clamp(demandScore, 0, 20),
      salesAcceleration: accelerationScore(candidate.sales.trend, candidate.sales.trendRatio),
      historicalSellThrough: historicalSellThroughScore(candidate.representative),
      sourceAvailability: sourceAvailabilityScore(candidate.totalAvailable, candidate.calculatedNeed),
      otwTimingRisk: otwTimingRiskScore(candidate.otw),
      assortmentStrength: assortmentStrengthScore(candidate.representative),
      dataQuality: dataQualityScore(candidate.sales.sales90, candidate.representative),
    };
    const itemScore = clamp(
      Math.round(Object.values(scoreBreakdown).reduce((sum, component) => sum + component, 0)),
      0,
      100
    );
    const allocationCapacity = Math.min(candidate.totalAvailable, wholeNonNegative(candidate.calculatedNeed));
    return {
      ...candidate,
      allocationCapacity,
      scoreBreakdown,
      itemScore,
      urgencyBand: urgencyBand(itemScore),
      confidence: roundNumber(clamp(0.35 + itemScore / 150, 0.35, 0.97), 2),
      weight: Math.max(1, itemScore) * Math.max(1, candidate.sales.forecastRate * 10),
    };
  });

  candidates.sort(
    (a, b) =>
      b.itemScore - a.itemScore ||
      b.sales.forecastRate - a.sales.forecastRate ||
      b.representative.overallSellThroughPercentage - a.representative.overallSellThroughPercentage ||
      a.representative.stockItemName.localeCompare(b.representative.stockItemName)
  );

  let requestedTarget = autoTarget
    ? candidates.reduce((sum, candidate) => sum + candidate.calculatedNeed, 0)
    : wholeNonNegative(targetQuantity);
  const totalCapacity = candidates.reduce((sum, candidate) => sum + candidate.allocationCapacity, 0);
  requestedTarget = Math.max(0, requestedTarget);
  const resolveFairShareCap = () => candidates.length > 0 ? Math.ceil((requestedTarget / candidates.length) * 3) : requestedTarget;
  const fairShareCap = resolveFairShareCap();
  const itemAllocations = allocateWholeUnitsByWeight(
    candidates.map((candidate) => ({
      id: String(candidate.representative.stockItemId),
      capacity: Math.min(candidate.allocationCapacity, Math.max(1, fairShareCap)),
      weight: candidate.weight,
      priority: 100 - candidate.itemScore,
    })),
    Math.min(requestedTarget, totalCapacity)
  );

  const lines: SmartTransferForecastPreviewLine[] = [];
  for (const candidate of candidates) {
    const resolveItemSuggestedTotal = () => itemAllocations.get(String(candidate.representative.stockItemId)) ?? 0;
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
      const representative = candidate.representative;
      const resolveDaysUntilStockout = () => candidate.daysUntilStockout === null ? null : roundNumber(candidate.daysUntilStockout, 1);
      lines.push({
        ...representative,
        sourceLocationId: source.sourceLocationId,
        sourceLocationName: source.sourceLocationName,
        availableAtSource: source.availableQty,
        sourceCurrentStock: source.currentStock,
        sourceReserveQty: source.reserveQty,
        sourceAverageRate: source.averageRate,
        otwQty: wholeNonNegative(candidate.otw.rawQty),
        effectiveDestinationStock: wholeNonNegative(candidate.weightedEffectiveDestinationStock),
        suggestedQuantity,
        itemSuggestedTotal,
        calculatedNeed: candidate.calculatedNeed,
        confidence: candidate.confidence,
        classificationLabel: `${representative.classificationLabel} · ${candidate.itemScore}/100`,
        reason: buildForecastReason(candidate, source, suggestedQuantity, itemSuggestedTotal),
        forecastSales7Days: candidate.sales.sales7,
        forecastSales30Days: candidate.sales.sales30,
        forecastSales90Days: candidate.sales.sales90,
        forecastRate7Days: candidate.sales.rate7,
        forecastRate30Days: candidate.sales.rate30,
        forecastRate90Days: candidate.sales.rate90,
        forecastDailyRate: candidate.sales.forecastRate,
        forecastTrend: candidate.sales.trend,
        forecastTrendRatio: candidate.sales.trendRatio,
        weightedOtwQty: candidate.otw.weightedQty,
        reliableOtwBeforeStockoutQty: candidate.otw.reliableBeforeStockoutQty,
        daysUntilStockout: resolveDaysUntilStockout(),
        itemScore: candidate.itemScore,
        urgencyBand: candidate.urgencyBand,
        scoreBreakdown: candidate.scoreBreakdown,
      });
    }
  }
  lines.sort(
    (a, b) =>
      b.itemScore - a.itemScore ||
      b.forecastDailyRate - a.forecastDailyRate ||
      a.stockItemName.localeCompare(b.stockItemName) ||
      a.sourceLocationName.localeCompare(b.sourceLocationName)
  );

  const achievedQuantity = lines.reduce((sum, line) => sum + line.suggestedQuantity, 0);
  const shortfallQuantity = Math.max(0, requestedTarget - achievedQuantity);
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

  const uncertainOtwItems = candidates.filter((candidate) => candidate.otw.uncertainQty >= 1).length;
  const lowDataItems = candidates.filter((candidate) => candidate.sales.sales90 < 3).length;
  const warnings = base.warnings.filter((warning) => !/short by .* suitable calculated demand/i.test(warning));
  if (shortfallQuantity > 0) {
    warnings.push(
      `The forecast preview is short by ${shortfallQuantity} whole unit(s) because source stock after reserve was insufficient.`
    );
  }
  if (uncertainOtwItems > 0) {
    warnings.push(
      `${uncertainOtwItems} item(s) had OTW quantities discounted because destination assignment, ETA or tracking status was uncertain.`
    );
  }
  if (lowDataItems > 0) {
    warnings.push(`${lowDataItems} item(s) had limited 90-day sales history, so their forecast confidence is lower.`);
  }

  return {
    ...base,
    forecastingVersion: 1,
    targetQuantity: requestedTarget,
    achievedQuantity,
    shortfallQuantity,
    shortfall: shortfallQuantity > 0,
    lines,
    totalsBySource,
    warnings,
    summary: `Phase 1 forecast generated ${achievedQuantity} of ${requestedTarget} whole unit(s) for ${base.destinationLocationName} using weighted 7/30/90-day demand, sales trend, stockout urgency and ETA/shop-reliability-weighted OTW.`,
  };
}
