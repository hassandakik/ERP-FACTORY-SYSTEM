export type HeaderValue = string | null;
export type HeaderSelection = { mode: "include" | "exclude"; values: HeaderValue[] };
export type ColumnHeaderFilters<Field extends string> = {
  filters: Partial<Record<Field, HeaderSelection>>;
  sort?: { field: Field; direction: "asc" | "desc" };
};

export const MAX_COLUMN_HEADER_QUERY = 4600;
const MAX_VALUES_PER_COLUMN = 500;

/** Each data source must supply an explicit field allowlist for both filtering and sorting. */
export function createColumnHeaderContract<const Field extends string>(fields: readonly Field[]) {
  const allowed = new Set<string>(fields);
  const isField = (value: unknown): value is Field =>
    typeof value === "string" && allowed.has(value) &&
    value !== "__proto__" && value !== "constructor" && value !== "prototype";

  const empty: ColumnHeaderFilters<Field> = { filters: {} };
  function encode(value: ColumnHeaderFilters<Field>): string | null {
    return Object.keys(value.filters).length || value.sort ? JSON.stringify(value) : null;
  }
  function fits(value: ColumnHeaderFilters<Field>): boolean {
    if (Object.values<HeaderSelection | undefined>(value.filters).some((selection) =>
      selection !== undefined && selection.values.length > MAX_VALUES_PER_COLUMN)) return false;
    const encoded = encode(value);
    return !encoded || new URLSearchParams({ headerFilters: encoded }).toString().length <= MAX_COLUMN_HEADER_QUERY;
  }
  function parse(value: unknown): ColumnHeaderFilters<Field> | null {
    if (value === undefined) return empty;
    if (typeof value !== "string" || value.length > MAX_COLUMN_HEADER_QUERY) return null;
    try {
      const parsed = JSON.parse(value);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
          !parsed.filters || typeof parsed.filters !== "object" || Array.isArray(parsed.filters)) return null;
      const result: ColumnHeaderFilters<Field> = { filters: {} };
      for (const [field, selection] of Object.entries(parsed.filters)) {
        if (!isField(field) || !selection || typeof selection !== "object") return null;
        const { mode, values } = selection as HeaderSelection;
        if ((mode !== "include" && mode !== "exclude") || !Array.isArray(values) ||
            values.length > MAX_VALUES_PER_COLUMN ||
            values.some((v) => v !== null && (typeof v !== "string" || !v.length || v.includes("\u0000")))) return null;
        if (mode !== "exclude" || values.length) result.filters[field] = { mode, values: [...new Set(values)] };
      }
      if (parsed.sort !== undefined) {
        const { field, direction } = parsed.sort ?? {};
        if (!isField(field) || (direction !== "asc" && direction !== "desc")) return null;
        result.sort = { field, direction };
      }
      return fits(result) ? result : null;
    } catch {
      return null;
    }
  }

  return { empty, isField, encode, fits, parse };
}
