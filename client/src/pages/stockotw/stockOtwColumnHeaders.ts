import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { GroupedStockItem } from "@/lib/stockOtwWirePayload";

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);
const num = (value: number) => (Number.isFinite(value) ? String(Math.round(value)) : null);

/*
 * /stock-otw groups /api/containers/otw-items (non-POS, active company plus
 * authorized linked destination lines, no row limit) and, for Supplier Partner
 * companies, every SP container line. Rules run on the grouped items after the
 * search, grade, category and supplier controls. Total Cost and container
 * rates are not facets: their export is gated by the stock-rate and
 * container-cost roles.
 */
export const stockOtwColumns = defineLoadedTableColumns(
  ["item", "grade", "category", "qty", "containers"] as const,
  { item: "Item Name", grade: "Grade", category: "Category", qty: "Quantity", containers: "Containers" },
  { item: "text", grade: "text", category: "text", qty: "number", containers: "number" },
  {
    item: (row: GroupedStockItem) => text(row.stockItemName),
    grade: (row: GroupedStockItem) => text(row.gradeName),
    category: (row: GroupedStockItem) => text(row.categoryName),
    qty: (row: GroupedStockItem) => num(row.totalQuantity),
    containers: (row: GroupedStockItem) => num(row.containerCount),
  }
);
