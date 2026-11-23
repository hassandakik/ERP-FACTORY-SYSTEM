// Extracted from ./generateStockPdf.ts
import { toMoney } from "../lib/money";
import type { QueryResult } from "pg";

// ── Types ─────────────────────────────────────────────────────────────────────
interface StockRow {
  itemName: string;
  groupName: string;
  uom: string;
  qty: number;
  rate: number;
  totalValue: number;
}

export interface StockPdfOptions {
  includeZeroStock?: boolean;
  includeNegativeStock?: boolean;
  categoryId?: number | null;
}

export function generateStockPdfStep1(
  options: StockPdfOptions,
  result: QueryResult<{
    item_name: string;
    group_name: string | null;
    uom: string;
    quantity: string;
    average_rate: string | null;
    total_value: string | null;
  }>
) {
  const includeZeroStock = options.includeZeroStock === true;
  const includeNegativeStock = options.includeNegativeStock !== false;
  const rows: StockRow[] = result.rows
    .map((r) => ({
      itemName: r.item_name,
      groupName: r.group_name || "Unassigned",
      uom: r.uom || "BL",
      qty: toMoney(r.quantity).toNumber(),
      rate: toMoney(r.average_rate).toNumber(),
      totalValue: toMoney(r.total_value).toNumber(),
    }))
    .filter((r) => {
      if (!includeNegativeStock && r.qty < 0) return false;
      if (!includeZeroStock && r.qty === 0) return false;
      return true;
    });

  const grouped: { groupName: string; items: StockRow[] }[] = [];
  for (const row of rows) {
    const last = grouped[grouped.length - 1];
    if (last && last.groupName === row.groupName) last.items.push(row);
    else grouped.push({ groupName: row.groupName, items: [row] });
  }
  return { rows, grouped };
}
