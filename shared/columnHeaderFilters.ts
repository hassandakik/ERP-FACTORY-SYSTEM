import { parseHeaderCondition, type HeaderCondition, type HeaderKind } from "./columnHeaderConditions";

export type HeaderValue = string | null;
export type HeaderSelection = { mode: "include" | "exclude"; values: HeaderValue[] };
export type ColumnHeaderFilters<Field extends string> = {
  filters: Partial<Record<Field, HeaderSelection>>;
  conditions?: Partial<Record<Field, HeaderCondition>>;
  sort?: { field: Field; direction: "asc" | "desc" };
};

/** Check/uncheck only a known set of facet values, preserving choices outside the search window. */
export function updateHeaderSelectionValues(
  selection: HeaderSelection, values: readonly HeaderValue[], checked: boolean
): HeaderSelection {
  const result = new Set(selection.values);
  for (const value of values) {
    if ((selection.mode === "include") === checked) result.add(value);
    else result.delete(value);
  }
  return { mode: selection.mode, values: [...result] };
}

export const MAX_COLUMN_HEADER_QUERY = 4600;
const MAX_VALUES_PER_COLUMN = 500;

/** Each data source must supply an explicit field allowlist for both filtering and sorting. */
export function createColumnHeaderContract<const Field extends string>(
  fields: readonly Field[],
  kinds: Partial<Record<Field, HeaderKind>> = {},
  strictComparisons = false
) {
  const allowed = new Set<string>(fields);
  const isField = (value: unknown): value is Field =>
    typeof value === "string" &&
    allowed.has(value) &&
    value !== "__proto__" &&
    value !== "constructor" &&
    value !== "prototype";

  const empty: ColumnHeaderFilters<Field> = { filters: {} };
  function encode(value: ColumnHeaderFilters<Field>): string | null {
    return Object.keys(value.filters).length || Object.keys(value.conditions ?? {}).length || value.sort
      ? JSON.stringify(value)
      : null;
  }
  function fits(value: ColumnHeaderFilters<Field>): boolean {
    if (
      Object.values<HeaderSelection | undefined>(value.filters).some(
        (selection) => selection !== undefined && selection.values.length > MAX_VALUES_PER_COLUMN
      )
    )
      return false;
    for (const [field, condition] of Object.entries(value.conditions ?? {})) {
      if (!isField(field) || value.filters[field] || !kinds[field] || !parseHeaderCondition(kinds[field], condition, strictComparisons))
        return false;
    }
    const encoded = encode(value);
    return !encoded || new URLSearchParams({ headerFilters: encoded }).toString().length <= MAX_COLUMN_HEADER_QUERY;
  }
  function parse(value: unknown): ColumnHeaderFilters<Field> | null {
    if (value === undefined) return empty;
    if (typeof value !== "string" || value.length > MAX_COLUMN_HEADER_QUERY) return null;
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
      const result: ColumnHeaderFilters<Field> = { filters: {} };
      for (const [field, selection] of Object.entries(parsed.filters)) {
        if (!isField(field) || !selection || typeof selection !== "object") return null;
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
      if (parsed.conditions !== undefined) {
        const conditions: Partial<Record<Field, HeaderCondition>> = {};
        if (!parsed.conditions || typeof parsed.conditions !== "object" || Array.isArray(parsed.conditions))
          return null;
        for (const [field, condition] of Object.entries(parsed.conditions)) {
          if (!isField(field) || !kinds[field] || Object.hasOwn(parsed.filters, field)) return null;
          const validated = parseHeaderCondition(kinds[field], condition, strictComparisons);
          if (!validated) return null;
          conditions[field] = validated;
        }
        if (Object.keys(conditions).length) result.conditions = conditions;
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
