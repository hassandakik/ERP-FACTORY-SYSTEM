import { PhoneFilterMenus } from "@/components/ui/phone-filter-row";
import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { createColumnHeaderContract, type ColumnHeaderFilters } from "@shared/columnHeaderFilters";
import { ColumnFilterMenu } from "./column-filter-menu";
import { DataTable } from "./data-table";
import {
  excelColumnSchema,
  scopedHeaderEncoded,
  serverResultMatches,
  withHeaderCondition,
  withHeaderSelection,
  type ExcelDataTableProps,
  type ExcelFilterConfig,
  type ScopedHeaderState,
} from "./data-table-excel-model";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { PanelsMessage, panelsCatalog } from "@/i18n/catalog/panels";

export type {
  ExcelColumn,
  ExcelColumnInput,
  ExcelDataTableProps,
  ExcelFilterConfig,
  ScopedHeaderState,
  ScopedHeaderResult,
} from "./data-table-excel-model";
export { scopedHeaderEncoded } from "./data-table-excel-model";

/** Use this for a server table so switching away and back cannot revive old filters. */
export function useScopedExcelHeaderState(scope: string) {
  const [saved, setSaved] = useState<ScopedHeaderState>({ scope, encoded: "" });
  if (saved.scope !== scope) setSaved({ scope, encoded: "" });
  const state = saved.scope === scope ? saved : { scope, encoded: "" };
  return {
    state,
    encoded: state.encoded,
    onChange: (next: ScopedHeaderState) => {
      if (next.scope === scope) setSaved(next);
    },
  };
}

type Schema<Row> = ReturnType<typeof excelColumnSchema<Row>>;
type Controls = {
  active: boolean;
  sort?: ColumnHeaderFilters<string>["sort"];
  render: (field: string, surface: "desktop" | "mobile") => ReactNode;
  clear: () => void | string;
};

function FilteredPresentation<Row>({
  table,
  schema,
  rows,
  controls,
  countLabel,
  pending,
}: {
  table: ExcelDataTableProps<Row>;
  schema: Schema<Row>;
  rows: readonly Row[];
  controls: Controls;
  countLabel: string;
  pending: boolean;
}) {
  const { t } = useModuleTranslation(panelsCatalog);
  const phone = useErpPhoneLayout() && (table.mobileLayout ?? "cards") === "cards";
  const { filtering: _filtering, filteredFooters, ...props } = table;
  const footers = filteredFooters?.(rows);
  const columns = schema.visible.map((column) => {
    const filterable = schema.fields.includes(column.id);
    const sort = controls.sort?.field === column.id ? controls.sort.direction : undefined;
    // One authoritative sort source; avoid wrapping a filter popover in a sort button.
    return {
      ...column,
      ...(footers && column.id in footers ? { footer: footers[column.id] } : {}),
      sortable: false,
      ...(filterable && column.excelFilter
        ? {
            header: controls.render(column.id, "desktop"),
            label: column.excelFilter.label,
            headerProps: {
              ...column.headerProps,
              "aria-sort":
                sort === "asc" ? ("ascending" as const) : sort === "desc" ? ("descending" as const) : ("none" as const),
            },
          }
        : {}),
    };
  });
  return (
    <div className="min-w-0" aria-busy={pending}>
      {schema.fields.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b px-2 py-1.5">
          <span className="text-xs text-muted-foreground" role="status">
            {pending ? t("panels.updatingFiltered") : countLabel}
          </span>
          <Button type="button" size="sm" variant="ghost" disabled={!controls.active} onClick={() => controls.clear()}>
            {t("panels.clearAllColumn")}
          </Button>
          {phone && (
            <div className="flex w-full flex-wrap gap-1" aria-label={t("panels.columnFilters")}>
              <PhoneFilterMenus>
                {schema.fields.map((field) => (
                  <div key={field}>{controls.render(field, "mobile")}</div>
                ))}
              </PhoneFilterMenus>
            </div>
          )}
        </div>
      )}
      <DataTable {...props} columns={columns} rows={rows} sort={null} loading={pending || props.loading} />
    </div>
  );
}

function LoadedExcelTable<Row>({ table, schema }: { table: ExcelDataTableProps<Row>; schema: Schema<Row> }) {
  const { t: mt } = useModuleTranslation(panelsCatalog);
  const config = table.filtering as Extract<ExcelFilterConfig, { mode: "loaded" }>;
  const columns = defineLoadedTableColumns(schema.fields, schema.labels, schema.kinds, schema.values, true);
  const menus = useLoadedTableColumnMenus(table.rows, columns, config.scope, "excel-column");
  return (
    <FilteredPresentation
      table={table}
      schema={schema}
      rows={menus.filteredRows}
      controls={menus}
      pending={Boolean(table.loading)}
      countLabel={mt("panels.showingOfRecords", {
        count: String(menus.filteredRows.length),
        count2: table.rows.length,
      })}
    />
  );
}

function ServerExcelTable<Row>({ table, schema }: { table: ExcelDataTableProps<Row>; schema: Schema<Row> }) {
  const { t: mt } = useModuleTranslation(panelsCatalog);
  const config = table.filtering as Extract<ExcelFilterConfig, { mode: "server" }>;
  const instance = useId();
  // Existing server contracts retain their supported operators unless the endpoint opts in.
  const contract = createColumnHeaderContract(schema.fields, schema.kinds, config.strictComparisons ?? false);
  const encoded = scopedHeaderEncoded(config.scope, config.state);
  const query = contract.parse(encoded || undefined);
  const clear = () => config.onChange({ scope: config.scope, encoded: "" });
  if (!query) {
    const { filtering: _filtering, ...props } = table;
    return (
      <div className="space-y-2">
        <p role="alert" className="text-sm text-muted-foreground">
          <PanelsMessage k="panels.columnConfiguration" />
        </p>
        <Button type="button" variant="outline" size="sm" onClick={clear}>
          <PanelsMessage k="panels.clearAllColumn" />
        </Button>
        <DataTable
          {...props}
          rows={[]}
          columns={schema.visible.map((c) => ({ ...c, sortable: false }))}
          sort={null}
          emptyMessage={mt("panels.reloadRequired")}
        />
      </div>
    );
  }
  function save(next: ColumnHeaderFilters<string>) {
    const value = contract.encode(next);
    if (!contract.fits(next) || !contract.parse(value ?? undefined)) return mt("panels.invalidFilterOrToo");
    config.onChange({ scope: config.scope, encoded: value ?? "" });
  }
  const controls: Controls = {
    active: encoded !== "",
    sort: query.sort,
    clear,
    render: (field, surface) => (
      <ColumnFilterMenu
        label={schema.labels[field]}
        testId={`excel-column-${surface}-${field}`}
        selection={query.filters[field]}
        condition={{
          kind: schema.kinds[field],
          strictComparisons: config.strictComparisons,
          current: query.conditions?.[field],
          save: (condition) => save(withHeaderCondition(query, field, condition)),
        }}
        sort={query.sort?.field === field ? query.sort.direction : undefined}
        onApply={(selection) => save(withHeaderSelection(query, field, selection))}
        onSort={(direction) => save({ ...query, sort: direction ? { field, direction } : undefined })}
        queryKey={["excel-server-facet", instance, config.scope, encoded, field]}
        loadOptions={(search, offset, signal) =>
          config.loadOptions({ scope: config.scope, encoded, field, search, offset, signal })
        }
      />
    ),
  };
  const matched = serverResultMatches(config.scope, encoded, config.requestKey, config.resultState);
  const rows = matched ? table.rows : [];
  return (
    <FilteredPresentation
      table={table}
      schema={schema}
      rows={rows}
      controls={controls}
      pending={!table.error && (!matched || Boolean(table.loading))}
      countLabel={
        config.total == null
          ? mt("panels.showingRecordsOnThis", { count: String(rows.length) })
          : mt("panels.showingOfMatchingRecords", { count: String(rows.length), total: config.total })
      }
    />
  );
}

/**
 * Opt-in facade over DataTable. Loaded mode requires the entire authorized list.
 * Server mode requires authorized predicates, count, facets and ordering before pagination.
 * Never enable this on a posting editor. The owner must preserve totals, exports, row identity and scope.
 */
export function ExcelDataTable<Row>(table: ExcelDataTableProps<Row>) {
  const { t: mt } = useModuleTranslation(panelsCatalog);
  const { filtering, columns, ...props } = table;
  const schema = excelColumnSchema(columns, filtering.mode);
  if (!schema.valid || (filtering.mode === "loaded" && !filtering.complete)) {
    return (
      <DataTable
        {...props}
        columns={schema.visible.map((c) => ({ ...c, sortable: false }))}
        rows={[]}
        sort={null}
        loading={schema.valid && !props.error && Boolean(props.loading)}
        error={!schema.valid || props.error}
        errorMessage={!schema.valid ? mt("panels.invalidColumnFilterConfigurati") : props.errorMessage}
        emptyMessage={mt("panels.waitingForTheComplete")}
      />
    );
  }
  const key = JSON.stringify([
    filtering.mode,
    filtering.scope,
    schema.signature,
    filtering.mode === "server" ? (filtering.strictComparisons ?? false) : true,
  ]);
  return filtering.mode === "loaded" ? (
    <LoadedExcelTable key={key} table={table} schema={schema} />
  ) : (
    <ServerExcelTable key={key} table={table} schema={schema} />
  );
}
