import { toMoney, sumMoney } from "../../lib/money";

interface Input {
  supplierId: number | null;
  containerId: number | null;
  kg: string;
  cost: string;
}

/** Waste is recorded against the entire batch. Other finished articles are not losses. */
export function estimateMix(rows: Input[], weight: number, extra: number, margin: number, waste: string | null) {
  const total = sumMoney(rows.map((row) => row.kg));
  if (!total.gt(0) || !(weight > 0) || margin < 0 || margin >= 100) return null;
  const material = sumMoney(rows.map((row) => toMoney(row.kg).times(toMoney(row.cost)))).div(total);
  const cost = material.plus(extra).times(weight);
  const profit = cost.times(margin).div(100 - margin);
  const historicalWastePct = waste === null ? null : toMoney(waste).times(100).div(total).toDecimalPlaces(2).toNumber();
  return {
    sources: rows.map(({ supplierId, containerId, kg }) => {
      const share = toMoney(kg).div(total);
      return { supplierId, containerId, kgRatio: share.toNumber(), kgPerBale: share.times(weight).toNumber() };
    }),
    expectedCostPerBale: cost.toDecimalPlaces(2).toNumber(),
    expectedProfit: profit.toDecimalPlaces(2).toNumber(),
    historicalWastePct,
  };
}
