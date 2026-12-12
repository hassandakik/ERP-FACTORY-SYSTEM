import { toMoney } from "../../lib/money";

export type StockImage = { quantity: string | number; totalValue: string | number };

function counted(image: StockImage) {
  const value = toMoney(image.totalValue);
  return toMoney(image.quantity).gt(0) && value.gt(0) ? value : toMoney(0);
}

export function saleShortageEffect(before: StockImage, after: StockImage, quantity: string, moved: string) {
  const issue = toMoney(moved);
  if (
    !toMoney(after.quantity).lt(0) ||
    !issue.gt(0) ||
    !toMoney(quantity).gt(0) ||
    !toMoney(before.quantity).minus(after.quantity).eq(quantity) ||
    !toMoney(before.totalValue).minus(after.totalValue).eq(issue)
  )
    return null;
  const effect = counted(after).minus(counted(before)).plus(issue);
  return effect.gt(0) ? effect.toFixed(2) : null;
}

export function receiptShortageEffect(before: StockImage, after: StockImage, gross: string) {
  if (!toMoney(before.quantity).lt(0)) return null;
  const effect = counted(after).minus(counted(before)).minus(gross);
  return effect.isZero() ? null : effect.toFixed(2);
}

export function normalizeInventoryReportDay(value: unknown, today: string): string | null {
  if (value === undefined) return today;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "2000-01-01" || value > today)
    return null;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value ? value : null;
}
