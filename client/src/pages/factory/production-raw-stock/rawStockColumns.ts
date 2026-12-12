import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { RawStockRow } from "./RawStockTableHeader";

const kg = (value: string | undefined) => {
  const number = parseFloat(value || "0");
  return Number.isFinite(number) ? String(number) : null;
};

/*
 * /api/factory/raw-stock returns every raw-stock source of the Factory company
 * (no row limit). Rules run after the zero-balance toggle and before the rows
 * are grouped by category, so category subtotals and the rows export follow the
 * shown sources, as they followed the toggle before. The KPI cards keep every
 * source. Value (USD) and the rate per kg are costs and are never facets.
 */
export const rawStockColumns = defineLoadedTableColumns(
  ["category", "source", "received", "used", "free"] as const,
  {
    category: "Category",
    source: "Source / Supplier",
    received: "Total Received",
    used: "Total Used",
    free: "Available (Free)",
  },
  { category: "text", source: "text", received: "number", used: "number", free: "number" },
  {
    category: (row: RawStockRow) => row.categoryName?.trim() || "Uncategorized",
    source: (row: RawStockRow) => row.supplierName?.trim() || null,
    received: (row: RawStockRow) => kg(row.receivedKg),
    used: (row: RawStockRow) => kg(row.usedKg),
    free: (row: RawStockRow) => kg(row.freeKg),
  }
);
