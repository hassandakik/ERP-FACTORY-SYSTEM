import type { StockSlice } from "@/lib/api/locationInventoryReads";

type Line = StockSlice["rows"][number];
interface StockRow {
  key: string;
  code: string;
  unit: string;
  names: Set<string>;
  groupKeys: Set<string>;
  quantities: Map<string, number>;
}

function itemKey(company: number, item: Line) {
  const code = item.code?.trim();
  return code ? JSON.stringify([code, item.unit?.trim() || ""]) : JSON.stringify([company, item.itemId]);
}

// Group IDs are local to each company. Match by normalized name across companies.
function groupKey(item: Line) {
  return item.stockGroupName?.trim().toLowerCase() ?? "";
}

export function companyStockGroups(slices: StockSlice[]) {
  const options = new Map<string, string>();
  for (const slice of slices) {
    for (const item of slice.rows) {
      const key = groupKey(item);
      if (!options.has(key)) options.set(key, item.stockGroupName?.trim() ?? "");
    }
  }
  return [...options].sort(([a], [b]) => a.localeCompare(b));
}

export function companyStockRows(slices: StockSlice[], groups: readonly string[] = []) {
  const selected = new Set(groups);
  const rows = new Map<string, StockRow>();
  for (const slice of slices) {
    for (const item of slice.rows) {
      if (selected.size && !selected.has(groupKey(item))) continue;
      const key = itemKey(slice.companyId, item);
      const row: StockRow = rows.get(key) ?? {
        key,
        code: item.code || "",
        unit: item.unit || "",
        names: new Set(),
        groupKeys: new Set(),
        quantities: new Map(),
      };
      row.names.add(item.name);
      row.groupKeys.add(groupKey(item));
      const column = slice.companyId + "/" + item.locationId;
      row.quantities.set(column, (row.quantities.get(column) ?? 0) + Number(item.quantity));
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a, b) => a.code.localeCompare(b.code));
}
