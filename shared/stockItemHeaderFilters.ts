// Wire contract for the Stock Items pilot. Other tables can reuse the header
// picker, but must define their own allowed fields and server expressions.
export const stockItemHeaderFields = ["name", "group", "grade", "category", "aliases", "status"] as const;
export type StockItemHeaderField = (typeof stockItemHeaderFields)[number];
export type HeaderValue = string | null;
export type HeaderSelection = { mode: "include" | "exclude"; values: HeaderValue[] };
export type StockItemHeaders = {
  filters: Partial<Record<StockItemHeaderField, HeaderSelection>>;
  sort?: { field: StockItemHeaderField; direction: "asc" | "desc" };
};
export const emptyStockItemHeaders: StockItemHeaders = { filters: {} };
export const MAX_STOCK_ITEM_HEADER_QUERY = 4600;
const MAX_VALUES_PER_COLUMN = 500;

export function isStockItemHeaderField(value: unknown): value is StockItemHeaderField {
  return typeof value === "string" && (stockItemHeaderFields as readonly string[]).includes(value);
}

export function encodeStockItemHeaders(value: StockItemHeaders): string | null {
  return Object.keys(value.filters).length || value.sort ? JSON.stringify(value) : null;
}

export function stockItemHeadersFit(value: StockItemHeaders): boolean {
  if (Object.values(value.filters).some((selection) => selection.values.length > MAX_VALUES_PER_COLUMN)) return false;
  const encoded = encodeStockItemHeaders(value);
  return !encoded || new URLSearchParams({ headerFilters: encoded }).toString().length <= MAX_STOCK_ITEM_HEADER_QUERY;
}

export function parseStockItemHeaders(value: unknown): StockItemHeaders | null {
  if (value === undefined) return emptyStockItemHeaders;
  if (typeof value !== "string" || value.length > MAX_STOCK_ITEM_HEADER_QUERY) return null;
  try {
    const parsed = JSON.parse(value);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      !parsed.filters ||
      typeof parsed.filters !== "object" ||
      Array.isArray(parsed.filters)
    )
      return null;
    const result: StockItemHeaders = { filters: {} };
    for (const [field, selection] of Object.entries(parsed.filters)) {
      if (!isStockItemHeaderField(field) || !selection || typeof selection !== "object") return null;
      const { mode, values } = selection as HeaderSelection;
      if (
        (mode !== "include" && mode !== "exclude") ||
        !Array.isArray(values) ||
        values.length > MAX_VALUES_PER_COLUMN ||
        values.some((v) => v !== null && (typeof v !== "string" || !v.length || v.includes("\u0000")))
      )
        return null;
      if (mode !== "exclude" || values.length) result.filters[field] = { mode, values: [...new Set(values)] };
    }
    if (parsed.sort !== undefined) {
      const { field, direction } = parsed.sort ?? {};
      if (!isStockItemHeaderField(field) || (direction !== "asc" && direction !== "desc")) return null;
      result.sort = { field, direction };
    }
    return stockItemHeadersFit(result) ? result : null;
  } catch {
    return null;
  }
}
