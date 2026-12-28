import type { StockSlice } from "@/lib/api/locationInventoryReads";

type Line = StockSlice["rows"][number];
interface StockRow {
  key: string;
  code: string;
  unit: string;
  names: Set<string>;
  quantities: Map<string, number>;
}

function itemKey(company: number, item: Line) {
  const code = item.code?.trim();
  return code ? JSON.stringify([code, item.unit?.trim() || ""]) : JSON.stringify([company, item.itemId]);
}

export function companyStockRows(slices: StockSlice[]) {
  const rows = new Map<string, StockRow>();
  for (const slice of slices) {
    for (const item of slice.rows) {
      const key = itemKey(slice.companyId, item);
      const row: StockRow = rows.get(key) ?? {
        key,
        code: item.code || "",
        unit: item.unit || "",
        names: new Set(),
        quantities: new Map(),
      };
      row.names.add(item.name);
      const column = slice.companyId + "/" + item.locationId;
      row.quantities.set(column, (row.quantities.get(column) ?? 0) + Number(item.quantity));
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a, b) => a.code.localeCompare(b.code));
}
