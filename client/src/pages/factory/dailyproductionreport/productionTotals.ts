import type { ReportData } from "./types";

type ProductionTotalsInput = Pick<ReportData, "production" | "wipersGarbage">;

/**
 * Overview's regular production and waste buckets are disjoint. Count every
 * recorded bale exactly once, including dispatched garbage and sold bales.
 * Keep regular production valuation separate from physical output totals.
 */
export function getProductionTotals(data: ProductionTotalsInput | undefined) {
  const regularBales = data?.production.totalBales ?? 0;
  const regularWeightKg = data?.production.totalWeightKg ?? 0;
  const wasteBales = (data?.wipersGarbage.totalWipersQty ?? 0) + (data?.wipersGarbage.totalGarbageQty ?? 0);
  const wasteWeightKg = data?.wipersGarbage.totalWeightKg ?? 0;

  return {
    regularBales,
    regularWeightKg,
    wasteBales,
    wasteWeightKg,
    totalBales: regularBales + wasteBales,
    totalWeightKg: regularWeightKg + wasteWeightKg,
  };
}
