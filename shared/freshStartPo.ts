import Decimal from "decimal.js";
import type { SpContainer } from "./schema";

type Invoice = Pick<SpContainer,
  "id" | "companyId" | "goodsOtwVoucherId" | "invoiceTotalUsd" | "discountPct" |
  "freightEstimateUsd" | "surchargeUsd" | "fumigationUsd" | "documentChargesUsd"
>;

export interface PoRow {
  id: number | null;
  stockItemId: number;
  qty: string;
  unitRateUsd: string;
}

export function poSnapshot(invoice: Invoice, rows: readonly PoRow[]) {
  return JSON.stringify([
    invoice.companyId, invoice.id, invoice.goodsOtwVoucherId, invoice.invoiceTotalUsd,
    invoice.discountPct, invoice.freightEstimateUsd, invoice.surchargeUsd,
    invoice.fumigationUsd, invoice.documentChargesUsd,
    rows.map(({ id, stockItemId, qty, unitRateUsd }) => [id, stockItemId, qty, unitRateUsd]),
  ]);
}

const Exact = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const positive = (value: string) => /^\d{1,11}(?:\.\d{1,4})?$/.test(value) && new Exact(value).gt(0);

export function poTotals(invoice: Invoice, rows: readonly PoRow[]) {
  if (!rows.length || rows.length > 100) return null;
  const factor = new Exact(1).minus(new Exact(invoice.discountPct ?? 0).div(100));
  if (factor.lt(0) || factor.gt(1)) return null;
  let items = new Exact(0);
  let quantity = new Exact(0);
  const lines = [];
  for (const row of rows) {
    if (!row.stockItemId || !positive(row.qty) || !positive(row.unitRateUsd)) return null;
    const rate = new Exact(row.unitRateUsd).times(factor);
    const amount = rate.times(row.qty);
    lines.push({ rate: rate.toFixed(4), amount: amount.toFixed(2) });
    items = items.plus(amount);
    quantity = quantity.plus(row.qty);
  }
  const charges = Exact.sum(invoice.freightEstimateUsd ?? 0, invoice.surchargeUsd ?? 0,
    invoice.fumigationUsd ?? 0, invoice.documentChargesUsd ?? 0);
  const total = items.plus(charges).toDecimalPlaces(2);
  if (!total.gt(0) || total.gte("1e12") || quantity.gte("1e11")) return null;
  return { lines, quantity: quantity.toString(), items: items.toFixed(2), charges: charges.toFixed(2), total: total.toFixed(2) };
}
