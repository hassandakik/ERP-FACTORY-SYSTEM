import type { ColumnHeaderFilters, HeaderValue } from "./columnHeaderFilters";

export type ColumnValues<Row, Field extends string> = Readonly<Record<Field, (row: Row) => HeaderValue>>;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function matchingRows<Row, Field extends string>(
  rows: readonly Row[],
  state: ColumnHeaderFilters<Field>,
  values: ColumnValues<Row, Field>,
  ignore?: Field,
): Row[] {
  const predicates = (Object.keys(state.filters) as Field[]).flatMap((field) => {
    const selection = state.filters[field];
    if (field === ignore || !selection) return [];
    const chosen = new Set(selection.values);
    return [(row: Row) => chosen.has(values[field](row)) === (selection.mode === "include")];
  });
  return rows.filter((row) => predicates.every((test) => test(row)));
}

function compare(a: HeaderValue, b: HeaderValue, direction: "asc" | "desc"): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (direction === "asc" ? 1 : -1) * collator.compare(a, b);
}

/** Only use when the entire authorized dataset is already loaded. */
export function applyLoadedColumnHeaders<Row, Field extends string>(
  rows: readonly Row[],
  state: ColumnHeaderFilters<Field>,
  values: ColumnValues<Row, Field>,
): Row[] {
  const result = matchingRows(rows, state, values);
  const sort = state.sort;
  return sort ? result.sort((a, b) => compare(values[sort.field](a), values[sort.field](b), sort.direction)) : result;
}

export function loadedColumnFacet<Row, Field extends string>(
  rows: readonly Row[],
  state: ColumnHeaderFilters<Field>,
  values: ColumnValues<Row, Field>,
  field: Field,
): HeaderValue[] {
  const distinct = new Set(matchingRows(rows, state, values, field).map(values[field]));
  return [...distinct].sort((a, b) => compare(a, b, "asc"));
}

export function searchLoadedColumnFacet(values: readonly HeaderValue[], search: string, offset: number) {
  const normalized = search.trim().toLowerCase();
  const filtered = normalized ? values.filter((value) => (value ?? "(Blanks)").toLowerCase().includes(normalized)) : values;
  const end = offset + 75;
  return { values: filtered.slice(offset, end), nextOffset: end < filtered.length ? end : null };
}
