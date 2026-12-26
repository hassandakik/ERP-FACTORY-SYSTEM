import type { RowsExportColumn, RowsExportSheet } from "@/components/export/RowsExportMenu";
import { parseHeaderOperand } from "@shared/columnHeaderConditions";
import { createColumnHeaderContract, type ColumnHeaderFilters } from "@shared/columnHeaderFilters";
import { applyLoadedColumnHeaders, type ColumnValues } from "@shared/loadedColumnHeaders";
import type { InventoryItem } from "./locationInventoryTypes";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

export const locationItemFields = ["item", "category", "quantity"] as const;
export type LocationItemField = (typeof locationItemFields)[number];
export const locationItemKinds = { item: "text", category: "text", quantity: "number" } as const;
export const locationItemLabels = {
  get item() {
    return locationInventoryText("location-inventory.item");
  },
  get category() {
    return locationInventoryText("location-inventory.category");
  },
  get quantity() {
    return locationInventoryText("location-inventory.quantity");
  },
} as const;
export const locationItemContract = createColumnHeaderContract(locationItemFields, locationItemKinds);

export function readLocationQuantity(row: InventoryItem): number | null {
  const value = typeof row.quantity === "string" ? parseHeaderOperand("number", row.quantity.trim()) : row.quantity;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function locationQuantityTotal(rows: readonly InventoryItem[]): number {
  return rows.reduce((sum, row) => sum + (readLocationQuantity(row) ?? 0), 0);
}

export const locationItemValues: ColumnValues<InventoryItem, LocationItemField> = {
  item: (row) => row.stockItemName || null,
  category: (row) => row.categoryName || null,
  quantity: (row) => {
    const value = readLocationQuantity(row);
    return value === null ? null : String(value);
  },
};

export function applyLocationItemHeaders(
  fullLocationRows: readonly InventoryItem[],
  locationId: number,
  query: ColumnHeaderFilters<LocationItemField>
): InventoryItem[] {
  // The location endpoint authorizes the full result; never render an old location result during navigation.
  return applyLoadedColumnHeaders(
    fullLocationRows.filter((row) => row.locationId === locationId),
    query,
    locationItemValues,
    locationItemKinds
  );
}

type LocationItemsExportRow = { code: string; item: string; category: string | null; quantity: number | null };
const columns: readonly RowsExportColumn<LocationItemsExportRow>[] = [
  {
    get header() {
      return locationInventoryText("location-inventory.stockCode");
    },
    type: "text",
    value: (row) => row.code,
  },
  {
    get header() {
      return locationInventoryText("location-inventory.item");
    },
    type: "text",
    value: (row) => row.item,
  },
  {
    get header() {
      return locationInventoryText("location-inventory.category");
    },
    type: "text",
    value: (row) => row.category,
  },
  {
    get header() {
      return locationInventoryText("location-inventory.quantity");
    },
    type: "number",
    value: (row) => row.quantity,
  },
];

export function buildLocationItemsExport(
  rows: readonly InventoryItem[]
): Omit<RowsExportSheet<LocationItemsExportRow>, "name"> {
  return {
    // Do not give the export layer inventory cost or other row metadata.
    rows: rows.map((row) => ({
      code: row.stockItemCode,
      item: row.stockItemName,
      category: row.categoryName || null,
      quantity: readLocationQuantity(row),
    })),
    columns,
    footer: ["TOTAL", null, null, locationQuantityTotal(rows)],
  };
}
