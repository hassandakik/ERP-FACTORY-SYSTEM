import type { ReactNode } from "react";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { ColumnFilterToolbar } from "./columnFilterParts";
import {
  defineLoadedTableColumns,
  useLoadedTableColumnMenus,
  type ControlledLoadedColumnRules,
} from "@/hooks/useLoadedTableColumnMenus";
import type { DataTableColumnInput } from "@/components/ui/data-table-model";
import { excelHeaderValue } from "@/components/ui/data-table-excel-model";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockLedgerText, stockLedgerCatalog } from "@/i18n/catalog/stock-ledger";

/** Explicit field definitions for an existing complete, authorized report projection. */
export type StockReportColumn<Row> = {
  id: string;
  label: string;
  kind: HeaderKind;
  value: (row: Row) => string | number | null | undefined;
};

/** Only use for complete reports. Never pass a capped/paged list or a posting editor. */
export function useStockReportColumnMenus<Row>(
  rows: readonly Row[],
  definitions: readonly StockReportColumn<NoInfer<Row>>[],
  reportScope: string,
  testIdPrefix: string,
  onChange?: () => void,
  controlled?: ControlledLoadedColumnRules
) {
  const company = useOptionalCompany()?.selectedCompany;
  const fields = definitions.map((field) => field.id);
  const labels = Object.fromEntries(definitions.map((field) => [field.id, field.label]));
  const kinds = Object.fromEntries(definitions.map((field) => [field.id, field.kind]));
  const values = Object.fromEntries(
    definitions.map((field) => [field.id, (row: Row) => excelHeaderValue(field.value(row) ?? null)])
  );
  const scope = JSON.stringify([company?.id, company?.role, reportScope, fields]);
  const columns = defineLoadedTableColumns<Row, string>(fields, labels, kinds, values, true);
  return {
    ...useLoadedTableColumnMenus(rows, columns, scope, testIdPrefix, onChange, controlled),
    fields,
    total: rows.length,
    testIdPrefix,
  };
}

type MenuControls = {
  fields: readonly string[];
  active: boolean;
  clear: () => string | void;
  render: (field: string, surface: "mobile" | "desktop") => ReactNode;
  filteredRows: readonly unknown[];
  total: number;
  testIdPrefix: string;
};

/** Keep reset available even when no data rows match. Fixed totals/exports are deliberately separate. */
export function StockReportColumnControls({
  menus,
  allSurfaces = false,
  phoneBreakpoint = "md",
  note = stockLedgerText("stock-ledger.tableFiltersOnlyOriginal"),
}: {
  menus: MenuControls;
  allSurfaces?: boolean;
  phoneBreakpoint?: "sm" | "md";
  note?: string;
}) {
  const { t, tNode } = useModuleTranslation(stockLedgerCatalog);

  return (
    <div className="space-y-1 border-b px-2 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className="text-xs text-muted-foreground">
          {tNode("stock-ledger.stockReportColumnMenus.ofRows", {
            count: menus.filteredRows.length,
            total: menus.total,
          })}
        </span>
        <Button type="button" size="sm" variant="ghost" disabled={!menus.active} onClick={() => menus.clear()}>
          {t("stock-ledger.stockReportColumnMenus.clearAllColumnFilters")}
        </Button>
        {menus.active && note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      <div
        className={
          allSurfaces ? "" : phoneBreakpoint === "sm" ? "sm:hidden phone-land:block" : "md:hidden phone-land:block"
        }
        data-column-filter-strip=""
      >
        <ColumnFilterToolbar
          testId={`${menus.testIdPrefix}-filters`}
          label={t("stock-ledger.stockReportColumnMenus.columnFilters")}
          compact={allSurfaces}
        >
          {menus.fields.map((field) => (
            <div key={field}>{menus.render(field, allSurfaces ? "desktop" : "mobile")}</div>
          ))}
        </ColumnFilterToolbar>
      </div>
    </div>
  );
}

/** Attach only existing, authorized filter fields to their actual desktop columns. */
export function withReportHeaderMenus<Row>(
  columns: readonly DataTableColumnInput<Row>[],
  menus: Pick<MenuControls, "fields" | "render">,
  aliases: Readonly<Record<string, string>> = {},
  enabled = true
): DataTableColumnInput<Row>[] {
  if (!enabled) return [...columns];
  return columns.map((column) => {
    if (!column) return column;
    const field = aliases[column.id] ?? column.id;
    return menus.fields.includes(field) ? { ...column, headerMenu: menus.render(field, "desktop") } : column;
  });
}
