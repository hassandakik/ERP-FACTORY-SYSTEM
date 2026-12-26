import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { GroupedStockItem } from "@/lib/stockOtwWirePayload";
import { stockotwText } from "@/i18n/catalog/stockotw";

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);
const num = (value: number) => (Number.isFinite(value) ? String(Math.round(value)) : null);
const fields = ["item", "grade", "category", "qty", "containers", "supplier", "cost"] as const;

/** Match the grouped supplier label, not an invented individual container row. */
export function supplierLabel(item: GroupedStockItem): string {
  const names = Array.from(new Set(item.containers.map((c) => c.supplierName)));
  return names.length === 0 ? "" : names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
}

/** The complete company-scoped grouped projection; costs require the resolved grant. */
export function stockOtwColumns(costsAllowed: boolean) {
  return defineLoadedTableColumns(
    fields.filter((field) => costsAllowed || field !== "cost"),
    {
      item: stockotwText("stockotw.itemName"),
      grade: stockotwText("stockotw.grade"),
      category: stockotwText("stockotw.category"),
      qty: stockotwText("stockotw.quantity"),
      containers: stockotwText("stockotw.containers3"),
      supplier: stockotwText("stockotw.supplier"),
      cost: stockotwText("stockotw.totalCost"),
    },
    {
      item: "text",
      grade: "text",
      category: "text",
      qty: "number",
      containers: "number",
      supplier: "text",
      cost: "number",
    },
    {
      item: (row: GroupedStockItem) => text(row.stockItemName),
      grade: (row: GroupedStockItem) => text(row.gradeName),
      category: (row: GroupedStockItem) => text(row.categoryName),
      qty: (row: GroupedStockItem) => num(row.totalQuantity),
      containers: (row: GroupedStockItem) => num(row.containerCount),
      supplier: (row: GroupedStockItem) => text(supplierLabel(row)),
      cost: (row: GroupedStockItem) => (Number.isFinite(row.totalCost) ? String(row.totalCost) : null),
    },
    true
  );
}
