import { type ReactNode, useState } from "react";
import { Link } from "wouter";
import { cellKind, type ReportColumn, type ReportRow, type ReportTable } from "@shared/factoryIntelligence/report";
import { TableViewOptions } from "@/components/TableViewOptions";
import { ExcelDataTable, type ExcelColumn } from "@/components/ui/data-table-excel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useTablePrefs } from "@/hooks/use-table-prefs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { type CellFormat, isNumericKind, useCellFormat } from "./useCellFormat";
import { useSuiteCompany } from "./useReport";
import { factorySetupText } from "@/i18n/catalog/factory-setup";

const STATUS_VARIANT: Record<string, "success" | "warning" | "destructive" | "muted"> = {
  "On target": "success",
  "Near target": "warning",
  "Below target": "destructive",
  Reconciled: "success",
  Warning: "warning",
  Unexplained: "destructive",
  "Insufficient information": "muted",
  "Fast Moving": "success",
  Normal: "success",
  "Slow Moving": "warning",
  "At Risk": "warning",
  "Potential Dead Stock": "destructive",
  "Confirmed by Owner": "destructive",
  "Insufficient Data": "muted",
  High: "destructive",
  Medium: "warning",
  Low: "muted",
};
/** A status may start with its coloured mark; the words after it decide the badge. */
const variantOf = (status: string) => STATUS_VARIANT[status.replace(/^[^\p{L}]+/u, "")] ?? "muted";
/** Sentences need room, or one narrow column makes every row tall. */
const LONG_TEXT = new Set(["reason", "action", "cause", "basis", "note"]);
const STATUS_COLUMNS = new Set(["status", "classification", "priority", "severity"]);

/** The columns worth comparing down a table; the first one present gets a bar behind its number. */
const COMPARED = ["kg", "actual_kg", "bales", "total"];
export interface CellBar {
  column: string;
  largest: number;
}

function barOf(table: ReportTable, visible: readonly ReportColumn[]): CellBar | undefined {
  if (!table.detail || table.rows.length < 3) return undefined;
  const column = COMPARED.find((id) => visible.some((entry) => entry.id === id));
  if (!column) return undefined;
  const amounts = table.rows.map((row) => Number(row[column] ?? 0));
  const largest = Math.max(...amounts);
  return largest > 0 && Math.min(...amounts) >= 0 ? { column, largest } : undefined;
}

function CellContent({
  column,
  row,
  format,
  bar,
}: {
  column: ReportColumn;
  row: ReportRow;
  format: CellFormat;
  bar?: CellBar;
}) {
  const value = row[column.id];
  const text = format.cell(value, cellKind(column, row));
  const href = column.hrefKey ? row[column.hrefKey] : null;
  if (typeof href === "string" && href !== "")
    return (
      <Link
        href={href}
        className="text-primary underline-offset-2 hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        {text}
      </Link>
    );
  if (STATUS_COLUMNS.has(column.id) && typeof value === "string")
    return (
      <Badge variant={variantOf(value)} className="whitespace-normal">
        {text}
      </Badge>
    );
  if (bar?.column === column.id)
    return (
      <span className="inline-flex min-w-28 flex-col items-stretch gap-1">
        <span>{text}</span>
        <span className="h-1 rounded-full bg-muted" aria-hidden="true">
          <span
            className="block h-full rounded-full bg-[hsl(var(--chart-1))]"
            style={{ width: `${(Number(value ?? 0) / bar.largest) * 100}%` }}
          />
        </span>
      </span>
    );
  return text;
}

export interface ColumnChoice {
  visible: (tableId: string, columns: readonly ReportColumn[]) => ReportColumn[];
  options: (tableId: string, columns: readonly ReportColumn[]) => ReactNode;
}

/** Column choices are kept per page and company on this device; exports follow them. */
export function useColumnChoice(page: string): ColumnChoice {
  const { companyId } = useSuiteCompany();
  const { prefs, setPrefs } = useTablePrefs(`factory-intelligence:${page}`, { companyId });
  const shown = (tableId: string, column: ReportColumn, index: number) =>
    index === 0 || (prefs.columns?.[`${tableId}.${column.id}`] ?? !column.optional);
  return {
    visible: (tableId, columns) => columns.filter((column, index) => shown(tableId, column, index)),
    options: (tableId, columns) => (
      <TableViewOptions
        columns={columns.map((column, index) => ({ key: column.id, label: column.label, required: index === 0 }))}
        visibility={Object.fromEntries(columns.map((column, index) => [column.id, shown(tableId, column, index)]))}
        onVisibilityChange={(key, visible) =>
          setPrefs((previous) => ({ ...previous, columns: { ...previous.columns, [`${tableId}.${key}`]: visible } }))
        }
        data-testid={`columns-${tableId}`}
      />
    ),
  };
}

export interface RowAction {
  header: string;
  render: (row: ReportRow) => ReactNode;
}

/** Names stay on one or two lines instead of one word a line. */
function widthOf({ id, kind }: ReportColumn) {
  const width = LONG_TEXT.has(id)
    ? "min-w-64"
    : kind === "text" && (id === "label" || id === "name")
      ? "min-w-40"
      : null;
  return width ? { className: width, headerClassName: width } : {};
}

export function tableColumns(
  columns: readonly ReportColumn[],
  format: CellFormat,
  total?: ReportRow,
  bar?: CellBar
): ExcelColumn<ReportRow>[] {
  return columns.map((column, index) => ({
    id: column.id,
    header: column.label,
    label: column.label,
    value: (row) => row[column.id],
    cell: (row) => <CellContent column={column} row={row} format={format} bar={bar} />,
    numeric: isNumericKind(column.kind),
    ...widthOf(column),
    excelFilter: {
      label: column.label,
      kind: isNumericKind(column.kind) ? "number" : column.kind === "date" ? "date" : "text",
      value: (row) => {
        const value = row[column.id];
        return typeof value === "boolean" ? String(value) : (value ?? null);
      },
    },
    ...(index === 0 ? { phone: "title" as const } : {}),
    ...(total
      ? {
          footer:
            total[column.id] === undefined || total[column.id] === null
              ? ""
              : format.cell(total[column.id], column.kind),
        }
      : {}),
  }));
}

/** Rows open the records behind them only when every filter they need has a value. */
export function rowFilters(table: Pick<ReportTable, "detail">, row: ReportRow): Record<string, string> | null {
  if (!table.detail) return null;
  const entries = Object.entries(table.detail).map(([filter, key]) => [filter, row[key]] as const);
  if (entries.some(([, value]) => value === null || value === undefined || value === "")) return null;
  // The report's own `destination` parameter is the price list, so the filter has another name.
  return Object.fromEntries(
    entries.map(([filter, value]) => [filter === "destination" ? "destinationName" : filter, String(value)])
  );
}

/** Where a row leads: the records behind it, or the table that explains it. */
export type RowTarget = { filters: Record<string, string> } | { tableId: string };

function rowTarget(table: ReportTable, row: ReportRow): RowTarget | null {
  if (typeof row.table === "string" && row.table !== "") return { tableId: row.table };
  const filters = rowFilters(table, row);
  return filters ? { filters } : null;
}

type Props = {
  table: ReportTable;
  scope: string;
  visible: readonly ReportColumn[];
  onRow?: (row: ReportRow, target: RowTarget) => void;
  action?: RowAction;
};

/** Enough to see the leaders; the rest, with its filters, is one press away. */
const SHORT_ROWS = 10;

function RowsButton({ table, all, onToggle }: { table: ReportTable; all: boolean; onToggle: () => void }) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="print:hidden"
      onClick={onToggle}
      data-testid={`button-rows-${table.id}`}
    >
      {all
        ? t("factory.ownerIntelligence.showFewerRows")
        : t("factory.ownerIntelligence.showAllCountRows", { count: table.rows.length })}
    </Button>
  );
}

const leadsSomewhere = (table: ReportTable) =>
  !!table.detail || table.rows.some((row) => typeof row.table === "string");

function profitTotals(
  rows: readonly ReportRow[],
  visible: readonly ReportColumn[],
  format: CellFormat,
  short: boolean,
  period?: ReportRow
) {
  const sum = (key: string, scale = 1) => {
    let total = 0;
    for (const row of rows) {
      const value = row[key];
      if (typeof value !== "number") return null;
      total += Math.round(value * scale);
    }
    return total;
  };
  const value = sum("value", 100);
  const material = sum("material", 100);
  const kg = sum("kg", 1000);
  const profit = value === null || material === null ? null : (value - material) / 100;
  const total: ReportRow = {
    label: factorySetupText("factory-setup.total"),
    containers: sum("containers"),
    bales: sum("bales"),
    kg: kg === null ? null : kg / 1000,
    value: value === null ? null : value / 100,
    material: material === null ? null : material / 100,
    profit,
    profit_kg: profit !== null && kg ? (profit * 1000) / kg : null,
    unpriced: sum("unpriced"),
    ...period,
    ...(short ? { label: factorySetupText("factory-setup.totalAll", { count: String(rows.length) }) } : {}),
  };
  return Object.fromEntries(visible.map(({ id, kind }) => [id, id in total ? format.cell(total[id], kind) : ""]));
}

/** Static report totals and filters are only shown on the full list. */
function columnsFor(table: ReportTable, visible: readonly ReportColumn[], format: CellFormat, short: boolean) {
  const bar = barOf(table, visible);
  if (!short) return tableColumns(visible, format, table.total, bar);
  return tableColumns(visible, format, undefined, bar).map((column) => ({ ...column, excelFilter: undefined }));
}

function TableHints({ truncated, clickable }: { truncated: boolean; clickable: boolean }) {
  const { t } = useModuleTranslation(factoryCatalog);
  return (
    <>
      {truncated && (
        <p className="text-xs text-muted-foreground">{t("factory.ownerIntelligence.onlyTheFirstRowsAreListedOpen")}</p>
      )}
      {clickable && (
        <p className="text-xs text-muted-foreground print:hidden">
          {t("factory.ownerIntelligence.selectARowToSeeTheRecords")}
        </p>
      )}
    </>
  );
}

export function ReportTableView({ table, scope, visible, onRow, action }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const format = useCellFormat();
  const [all, setAll] = useState(false);
  const short = !all && table.rows.length > SHORT_ROWS + 3;
  const showProfitTotal =
    (table.id === "item" || table.id === "category" || table.id === "destination") &&
    ["value", "material", "profit", "profit_kg"].every((id) => table.columns.some((column) => column.id === id));
  const columns = columnsFor(table, visible, format, short);
  if (action) columns.push({ id: "row_action", header: action.header, cell: action.render, phone: "actions" });
  const clickable = !!onRow && leadsSomewhere(table);
  const open = (row: ReportRow) => {
    const target = rowTarget(table, row);
    if (target) onRow?.(row, target);
  };
  return (
    <div className="space-y-2">
      <ExcelDataTable
        columns={columns}
        filteredFooters={
          showProfitTotal
            ? (rows) =>
                profitTotals(
                  short ? table.rows : rows,
                  visible,
                  format,
                  short,
                  short || rows.length === table.rows.length ? table.total : undefined
                )
            : undefined
        }
        rows={short ? table.rows.slice(0, SHORT_ROWS) : table.rows}
        maxHeight={all ? "70vh" : undefined}
        rowKey={(row, index) => String(row.key ?? row.id ?? index)}
        filtering={{ mode: "loaded", scope: `${scope}:${table.id}`, complete: true }}
        emptyMessage={t("factory.ownerIntelligence.nothingToShowForThisPeriod")}
        aria-label={table.title}
        data-testid={`table-${table.id}`}
        onRowClick={clickable ? open : undefined}
      />
      {(short || all) && <RowsButton table={table} all={all} onToggle={() => setAll(!all)} />}
      <TableHints truncated={!!table.truncated} clickable={clickable} />
    </div>
  );
}
