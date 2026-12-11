import Decimal from "decimal.js";
import type { BaleMeta } from "./types";

function finiteAmount(value: string | undefined): Decimal | null {
  if (value == null || !value.trim()) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? new Decimal(value) : null;
}

type BaleGroup = { count: number; totalAmount: Decimal | null };

function addBalePrice(group: BaleGroup, price: Decimal | null): BaleGroup {
  return {
    count: group.count + 1,
    totalAmount: group.totalAmount === null || price === null ? null : group.totalAmount.plus(price),
  };
}

/** Catalogue production prices and the fallback are USD. Never add native transaction money to either. */
export function groupBaleStockUsd(bales: readonly BaleMeta[], amountUsd: string) {
  const booked = finiteAmount(amountUsd);
  const fallback = bales.length && booked !== null ? booked.div(bales.length) : null;
  const groups = new Map<string, BaleGroup>();
  for (const bale of bales) {
    const key = bale.productName || bale.ref || "Unknown";
    const group = groups.get(key) ?? { count: 0, totalAmount: new Decimal(0) };
    groups.set(key, addBalePrice(group, finiteAmount(bale.productionPrice) ?? fallback));
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([name, group]) => [name, { count: group.count, totalAmount: group.totalAmount?.toString() ?? null }] as const
    );
}
