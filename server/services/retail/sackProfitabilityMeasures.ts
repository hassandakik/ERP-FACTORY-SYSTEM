import type {
  SackProfitMetrics,
  SackProfitGroup,
} from "@shared/retailSackProfitability";
import { MoneyDecimal } from "../../lib/money";
import { requireEvidence } from "./sackProfitabilityFilters";
import { dollars } from "./sackProfitabilityPieces";
export const counts = () => ({
  quantity: 0,
  sold: 0,
  remaining: 0,
  lost: 0,
  transit: 0,
  cost: 0n,
  revenue: 0n,
  cogs: 0n,
  stock: 0n,
  loss: 0n,
});
export type Measures = ReturnType<typeof counts>;
export function add(a: Measures, b: Measures) {
  a.quantity += b.quantity;
  a.sold += b.sold;
  a.remaining += b.remaining;
  a.lost += b.lost;
  a.transit += b.transit;
  requireEvidence(
    Number.isSafeInteger(a.quantity),
    "Report quantity exceeds supported precision",
  );
  a.cost += b.cost;
  a.revenue += b.revenue;
  a.cogs += b.cogs;
  a.stock += b.stock;
  a.loss += b.loss;
}
function percent(value: bigint | number, total: bigint | number) {
  return total === 0 || total === 0n
    ? null
    : new MoneyDecimal(value.toString())
        .times(100)
        .div(total.toString())
        .toFixed(2);
}
export function measures(m: Measures): SackProfitMetrics {
  return {
    originalQuantity: m.quantity,
    soldQuantity: m.sold,
    remainingQuantity: m.remaining,
    lostQuantity: m.lost,
    inTransitQuantity: m.transit,
    originalCost: dollars(m.cost),
    salesRevenue: dollars(m.revenue),
    costOfGoodsSold: dollars(m.cogs),
    grossProfit: dollars(m.revenue - m.cogs),
    remainingCost: dollars(m.stock),
    lossCost: dollars(m.loss),
    sellThroughPct: percent(m.sold, m.quantity),
    grossMarginPct: percent(m.revenue - m.cogs, m.revenue),
  };
}
export type Group = { label: string; m: Measures };
export function group(
  map: Map<string, Group>,
  key: string,
  label: string,
  m: Measures,
) {
  const g = map.get(key) ?? { label, m: counts() };
  add(g.m, m);
  map.set(key, g);
}
export function groups(map: Map<string, Group>): SackProfitGroup[] {
  return [...map]
    .map(([key, g]) => ({ key, label: g.label, ...measures(g.m) }))
    .sort(
      (a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key),
    );
}
