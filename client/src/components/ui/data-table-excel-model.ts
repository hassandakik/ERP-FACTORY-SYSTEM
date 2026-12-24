import { defined } from "@shared/defined";
import type { HeaderKind, HeaderCondition } from "@shared/columnHeaderConditions";
import type { ColumnHeaderFilters, HeaderSelection, HeaderValue } from "@shared/columnHeaderFilters";
import type { DataTableColumn, DataTableProps } from "./data-table";
import type { ColumnFilterOptionsPage } from "./column-filter-menu";

export interface ExcelColumn<Row> extends DataTableColumn<Row> {
  /** Explicit opt-in. IDs must match server allowlists in paged mode. */
  excelFilter?: { label: string; kind: HeaderKind; value?: (row: Row) => HeaderValue | number };
}

export type ExcelColumnInput<Row> = ExcelColumn<Row> | false | null | undefined;
export interface ScopedHeaderState {
  scope: string;
  encoded: string;
}

export interface ScopedHeaderResult extends ScopedHeaderState {
  /** Page or cursor request identity, including any other server criteria. */
  requestKey: string;
}

export type ExcelFilterConfig =
  | { mode: "loaded"; scope: string; complete: boolean }
  | {
      mode: "server";
      scope: string;
      state: ScopedHeaderState | null;
      /** Expected page/cursor identity. */
      requestKey: string;
      /** Echo the scope, rules and request key actually used by the successful request. */
      resultState: ScopedHeaderResult | null;
      onChange: (state: ScopedHeaderState) => void;
      loadOptions: (request: {
        scope: string;
        encoded: string;
        field: string;
        search: string;
        offset: number;
        signal: AbortSignal;
      }) => Promise<ColumnFilterOptionsPage>;
      /** Enable strict comparisons only when the endpoint implements and validates them. */
      strictComparisons?: boolean;
      total?: number;
    };

export type ExcelDataTableProps<Row> = Omit<
  DataTableProps<Row>,
  "columns" | "sort" | "onSortChange" | "defaultSort"
> & {
  columns: ReadonlyArray<ExcelColumnInput<NoInfer<Row>>>;
  filtering: ExcelFilterConfig;
  filteredFooters?: (rows: readonly Row[]) => Record<string, import("react").ReactNode>;
};

/** Empty is distinct from zero; preserve nonblank text identity, including leading zeros. */
export function excelHeaderValue(raw: HeaderValue | number): HeaderValue {
  if (typeof raw === "number") return Number.isFinite(raw) ? String(raw) : null;
  return raw === null || raw.trim() === "" ? null : raw;
}

export function scopedHeaderEncoded(scope: string, state: ScopedHeaderState | null): string {
  return state?.scope === scope ? state.encoded : "";
}

export function serverResultMatches(
  scope: string,
  encoded: string,
  requestKey: string,
  result: ScopedHeaderResult | null
): boolean {
  return result?.scope === scope && result.encoded === encoded && result.requestKey === requestKey;
}

export function withHeaderSelection(
  query: ColumnHeaderFilters<string>,
  field: string,
  selection?: HeaderSelection
): ColumnHeaderFilters<string> {
  const next = { ...query, filters: { ...query.filters }, conditions: { ...query.conditions } };
  delete next.conditions[field];
  if (selection) next.filters[field] = selection;
  else delete next.filters[field];
  return next;
}

export function withHeaderCondition(
  query: ColumnHeaderFilters<string>,
  field: string,
  condition: HeaderCondition
): ColumnHeaderFilters<string> {
  const next = { ...query, filters: { ...query.filters }, conditions: { ...query.conditions, [field]: condition } };
  delete next.filters[field];
  return next;
}

type FilterableExcelColumn<Row> = ExcelColumn<Row> & { excelFilter: NonNullable<ExcelColumn<Row>["excelFilter"]> };

export function excelColumnSchema<Row>(columns: ReadonlyArray<ExcelColumnInput<Row>>, mode: ExcelFilterConfig["mode"]) {
  const visible = columns.filter((column): column is ExcelColumn<Row> => Boolean(column));
  // Row-spans can depend on adjacent source rows. Require a separately qualified projection.
  const grouped = visible.some((column) => Boolean(column.rowSpan));
  const enabled = visible.filter(
    (column): column is FilterableExcelColumn<Row> =>
      Boolean(column.excelFilter) && column.phone !== "actions" && column.phone !== "hidden"
  );
  const fields = enabled.map((column) => column.id);
  const valid =
    !grouped &&
    new Set(visible.map((column) => column.id)).size === visible.length &&
    fields.every(
      (field) => field !== "__proto__" && field !== "constructor" && field !== "prototype" && field.length > 0
    ) &&
    (mode !== "loaded" || enabled.every((column) => typeof column.excelFilter?.value === "function"));
  return {
    visible,
    enabled,
    fields,
    valid,
    signature: JSON.stringify(enabled.map((column) => [column.id, column.excelFilter.kind])),
    labels: Object.fromEntries(enabled.map((column) => [column.id, column.excelFilter.label])),
    kinds: Object.fromEntries(enabled.map((column) => [column.id, column.excelFilter.kind])),
    values: Object.fromEntries(
      enabled.map((column) => [
        column.id,
        (row: Row) => excelHeaderValue(defined(column.excelFilter.value, "Excel filter value reader")(row)),
      ])
    ),
  };
}
