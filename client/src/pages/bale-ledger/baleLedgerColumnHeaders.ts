import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { BucketRow } from "./BaleLedgerSectionTableParts";

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);
const num = (value: number) => (Number.isFinite(value) ? String(value) : null);

/*
 * /bale-ledger sections (Current Stock, Wipers & Garbages, Stock Sold, Pending
 * Loading, Waste Dispatched). The response is the whole Factory company ledger
 * for its defined window (all active bales; sold/dispatched bales of the last
 * 90 days), so rules run on loaded product rows. Avg Sell/Bale and Total Sell
 * Value come from catalogue selling prices and have no separate cost-role contract on
 * this route, so they are not facets. Category and section subtotals keep
 * every row.
 */
export const baleLedgerColumns = defineLoadedTableColumns(
  ["category", "product", "bales", "weight"] as const,
  { category: "Category", product: "Product", bales: "Bales", weight: "Weight (kg)" },
  { category: "text", product: "text", bales: "number", weight: "number" },
  {
    category: (row: BucketRow) => text(row.categoryName) ?? "—",
    product: (row: BucketRow) => text(row.productName),
    bales: (row: BucketRow) => num(row.baleCount),
    weight: (row: BucketRow) => num(row.totalWeightKg),
  }
);
