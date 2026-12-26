import type { RowsExportColumn, RowsExportSheet } from "@/components/export/RowsExportMenu";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { StockGroupSummary } from "./locationInventoryTypes";
import { formatNumber } from "@/lib/format/numbers";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

const fields = ["name", "items", "quantity"] as const;
type Field = (typeof fields)[number];
const labels = {
  get name() {
    return locationInventoryText("location-inventory.name");
  },
  get items() {
    return locationInventoryText("location-inventory.items");
  },
  get quantity() {
    return locationInventoryText("location-inventory.totalQtyBl");
  },
};
const numberValue = (n: number) => (Number.isFinite(n) ? String(n) : null);

export const stockGroupOverviewColumns = defineLoadedTableColumns<StockGroupSummary, Field>(
  fields,
  labels,
  { name: "text", items: "number", quantity: "number" },
  {
    name: (row) => row.groupName || null,
    items: (row) => numberValue(row.itemCount),
    quantity: (row) => numberValue(row.totalQuantity),
  }
);

export const formatStockGroupQuantity = (quantity: number, exact: boolean) =>
  formatNumber(exact ? quantity : Math.floor(quantity), { maximumFractionDigits: 6 });

type ExportRow = { name: string; items: number; quantity: number };
const columns: readonly RowsExportColumn<ExportRow>[] = [
  { header: labels.name, type: "text", value: (group) => group.name },
  { header: labels.items, type: "number", value: (group) => group.items },
  { header: labels.quantity, type: "number", value: (group) => group.quantity },
];

export function buildStockGroupOverviewExport(
  groups: readonly StockGroupSummary[]
): Omit<RowsExportSheet<ExportRow>, "name"> {
  return {
    rows: groups.map((group) => ({ name: group.groupName, items: group.itemCount, quantity: group.totalQuantity })),
    columns,
    footer: [
      "TOTAL",
      groups.reduce((sum, group) => sum + group.itemCount, 0),
      groups.reduce((sum, group) => sum + group.totalQuantity, 0),
    ],
  };
}
