import Decimal from "decimal.js";
import type { StockSlice } from "@/lib/api/locationInventoryReads";

type Line = StockSlice["rows"][number];
interface StockRow {
  key: string;
  code: string;
  unit: string;
  names: Set<string>;
  groupKeys: Set<string>;
  quantities: Map<string, number>;
  values: Map<string, Decimal>;
  itemRefs: Map<number, Set<number>>;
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
        values: new Map(),
        itemRefs: new Map(),
      };
      const ids = row.itemRefs.get(slice.companyId) ?? new Set<number>();
      ids.add(item.itemId);
      row.itemRefs.set(slice.companyId, ids);
      row.names.add(item.name);
      row.groupKeys.add(groupKey(item));
      const column = slice.companyId + "/" + item.locationId;
      row.quantities.set(column, (row.quantities.get(column) ?? 0) + Number(item.quantity));
      if (slice.canViewCosts === true && item.totalValue != null) {
        row.values.set(column, (row.values.get(column) ?? new Decimal(0)).plus(item.totalValue));
      }
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a, b) => a.code.localeCompare(b.code));
}

/** Sum saved financial inventory values for the same visible locations as the quantity matrix. */
export function companyStockValue(row: StockRow, locationKeys: readonly string[]): Decimal {
  return locationKeys.reduce((sum, key) => sum.plus(row.values.get(key) ?? 0), new Decimal(0));
}

export function sumCompanyStockValues(rows: readonly StockRow[], locationKeys: readonly string[]): Decimal {
  return rows.reduce((sum, row) => sum.plus(companyStockValue(row, locationKeys)), new Decimal(0));
}

export function companyStockAverageCost(row: StockRow, locationKeys: readonly string[]): Decimal | undefined {
  const quantity = locationKeys.reduce((sum, key) => sum.plus(row.quantities.get(key) ?? 0), new Decimal(0));
  return quantity.gt(0) ? companyStockValue(row, locationKeys).div(quantity) : undefined;
}

type GroupedRow = { groupKeys: Iterable<string>; names: Iterable<string> };

/** Rows sorted by stock group, then by name. A row in several groups stays together, exactly once. */
export function orderedStockRows<Row extends GroupedRow>(
  rows: readonly Row[],
  groups: Iterable<readonly [string, string]>,
  unassigned: string
) {
  const labels = new Map(groups);
  const sections = new Map<string, { label: string; rows: Row[] }>();
  for (const row of rows) {
    const keys = [...row.groupKeys].sort();
    const id = JSON.stringify(keys);
    const section = sections.get(id) ?? {
      label: keys.map((key) => labels.get(key) || unassigned).join(" / "),
      rows: [],
    };
    section.rows.push(row);
    sections.set(id, section);
  }
  const name = (row: Row) => [...row.names].join(" / ");
  return [...sections.values()]
    .sort((a, b) => a.label.localeCompare(b.label))
    .flatMap((section) =>
      [...section.rows].sort((a, b) => name(a).localeCompare(name(b))).map((row) => ({ row, section }))
    );
}
