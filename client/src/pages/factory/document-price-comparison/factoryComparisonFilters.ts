import type { ComparisonRow } from "./factoryDocumentPriceComparison";

export const rangeFields = [
  { key: "quantity", label: "Quantity" },
  { key: "documentUnit", label: "Document / bale ($)" },
  { key: "currentUnit", label: "Current / bale ($)" },
  { key: "documentAmount", label: "Document value ($)" },
  { key: "currentAmount", label: "Current value ($)" },
  { key: "difference", label: "Gain / shortfall ($)" },
  { key: "unitDifference", label: "Difference / bale ($)" },
  { key: "percentDifference", label: "Difference (%)" },
  { key: "weightPerBaleKg", label: "Catalogue kg / bale" },
  { key: "totalWeight", label: "Catalogue total kg" },
] as const;
export type RangeKey = typeof rangeFields[number]["key"];
export type SortKey = RangeKey | "original" | "articleCode" | "name" | "status" | "category";
export type ComparisonFilters = {
  search: string;
  outcome: string[];
  status: string[];
  category: string[];
  activity: string;
  ranges: Partial<Record<RangeKey, { min: string; max: string }>>;
  sort: SortKey;
  descending: boolean;
};
export const defaultComparisonFilters = (): ComparisonFilters => ({
  search: "", outcome: [], status: [], category: [], activity: "all",
  ranges: {}, sort: "original", descending: false,
});
export const outcomeOptions = [
  ["all", "All outcomes"], ["positive", "Profit / positive"], ["negative", "Loss / negative"],
  ["zero", "Break-even"], ["matched", "Matched"], ["unresolved", "Unresolved"],
  ["changed", "Price changed"],
] as const;
export const activityOptions = [["all", "All activity"], ["active", "Active"], ["inactive", "Inactive"], ["unknown", "Unknown"]] as const;

export function rangeValue(row: ComparisonRow, field: RangeKey): number | null {
  if (field === "unitDifference") return row.difference !== null && row.quantity ? row.difference / row.quantity : null;
  if (field === "percentDifference") return row.difference !== null && row.documentAmount && row.documentAmount > 0
    ? row.difference / row.documentAmount * 100 : null;
  if (field === "totalWeight") return row.weightPerBaleKg != null && row.quantity !== null ? row.weightPerBaleKg * row.quantity : null;
  return row[field] ?? null;
}

export function categoryKey(row: ComparisonRow): string {
  return row.categoryId == null ? "unknown" : String(row.categoryId);
}
export function categoryLabel(key: string, names: ReadonlyMap<string, string>): string {
  return key === "unknown" ? "Uncategorized / unknown" : names.get(key) ?? "Category #" + key;
}
function outcomeMatches(row: ComparisonRow, outcome: string): boolean {
  const d = row.difference;
  switch (outcome) {
    case "positive": return d !== null && d > 0;
    case "negative": return d !== null && d < 0;
    case "zero": return d === 0;
    case "matched": return d !== null;
    case "unresolved": return d === null;
    case "changed": return d !== null && d !== 0;
    default: return true;
  }
}
export function filterComparisonRows(rows: readonly ComparisonRow[], filters: ComparisonFilters, names: ReadonlyMap<string, string> = new Map()): ComparisonRow[] {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const result = rows.filter(row => {
    const searchable = [row.name, row.articleCode, row.status, categoryLabel(categoryKey(row), names)].join(" ").toLowerCase();
    if (!terms.every(term => searchable.includes(term)) || (filters.outcome.length > 0 && !filters.outcome.some(outcome => outcomeMatches(row, outcome)))) return false;
    if (filters.status.length > 0 && !filters.status.includes(row.status)) return false;
    if (filters.category.length > 0 && !filters.category.includes(categoryKey(row))) return false;
    const activity = row.active === true ? "active" : row.active === false ? "inactive" : "unknown";
    if (filters.activity !== "all" && filters.activity !== activity) return false;
    return rangeFields.every(({ key }) => {
      const range = filters.ranges[key];
      if (!range || (!range.min.trim() && !range.max.trim())) return true;
      const value = rangeValue(row, key);
      const min = range.min.trim() ? Number(range.min) : -Infinity;
      const max = range.max.trim() ? Number(range.max) : Infinity;
      return value !== null && !Number.isNaN(min) && !Number.isNaN(max) && value >= min && value <= max;
    });
  });
  const sort = filters.sort;
  if (sort === "original") return result;
  const sortValue = (row: ComparisonRow): string | number | null => {
    if (sort === "category") return categoryLabel(categoryKey(row), names);
    if (sort === "articleCode" || sort === "name" || sort === "status") return row[sort];
    return rangeValue(row, sort);
  };
  return result.sort((a, b) => {
    const x = sortValue(a), y = sortValue(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const diff = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
    return filters.descending ? -diff : diff;
  });
}
export function comparisonFilterMetadata(filters: ComparisonFilters, names: ReadonlyMap<string, string>) {
  const result: {label: string; value: string}[] = [];
  if (filters.search.trim()) result.push({label:"Search",value:filters.search.trim()});
  if (filters.outcome.length) result.push({label:"Outcome",value:filters.outcome.map(outcome=>outcomeOptions.find(([key])=>key===outcome)?.[1] ?? outcome).join(", ")});
  if (filters.status.length) result.push({label:"Status",value:filters.status.join(", ")});
  if (filters.category.length) result.push({label:"Category",value:filters.category.map(key=>categoryLabel(key,names)).join(", ")});
  if (filters.activity !== "all") result.push({label:"Activity",value:filters.activity});
  for (const {key,label} of rangeFields) {
    const r = filters.ranges[key];
    if (r && (r.min.trim() || r.max.trim())) result.push({label,value:(r.min.trim() || "Any") + " to " + (r.max.trim() || "Any")});
  }
  if (filters.sort !== "original") result.push({label:"Sort",value:(rangeFields.find(r=>r.key===filters.sort)?.label ?? filters.sort) + (filters.descending ? " descending" : " ascending")});
  return result;
}
