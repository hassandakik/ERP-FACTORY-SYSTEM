import type { ReactNode } from "react";
import { Link } from "wouter";
import { cellKind, type ReportColumn, type ReportRow, type ReportTable } from "@shared/factoryIntelligence/report";
import { TableViewOptions } from "@/components/TableViewOptions";
import { ExcelDataTable, type ExcelColumn } from "@/components/ui/data-table-excel";
import { Badge } from "@/components/ui/badge";
import { useTablePrefs } from "@/hooks/use-table-prefs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { type CellFormat, isNumericKind, useCellFormat } from "./useCellFormat";
import { useSuiteCompany } from "./useReport";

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

function CellContent({ column, row, format }: { column: ReportColumn; row: ReportRow; format: CellFormat }) {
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

export function tableColumns(
  columns: readonly ReportColumn[],
  format: CellFormat,
  total?: ReportRow
): ExcelColumn<ReportRow>[] {
  return columns.map((column, index) => ({
    id: column.id,
    header: column.label,
    label: column.label,
    value: (row) => row[column.id],
    cell: (row) => <CellContent column={column} row={row} format={format} />,
    numeric: isNumericKind(column.kind),
    ...(LONG_TEXT.has(column.id) ? { className: "min-w-64", headerClassName: "min-w-64" } : {}),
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

export function ReportTableView({ table, scope, visible, onRow, action }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const format = useCellFormat();
  const columns: ExcelColumn<ReportRow>[] = tableColumns(visible, format, table.total);
  if (action) columns.push({ id: "row_action", header: action.header, cell: action.render, phone: "actions" });
  const clickable = !!onRow && (!!table.detail || table.rows.some((row) => typeof row.table === "string"));
  return (
    <div className="space-y-2">
      <ExcelDataTable
        columns={columns}
        rows={table.rows}
        rowKey={(row, index) => String(row.key ?? row.id ?? index)}
        filtering={{ mode: "loaded", scope: `${scope}:${table.id}`, complete: true }}
        emptyMessage={t("factory.ownerIntelligence.nothingToShowForThisPeriod")}
        aria-label={table.title}
        data-testid={`table-${table.id}`}
        onRowClick={
          clickable
            ? (row) => {
                const target = rowTarget(table, row);
                if (target) onRow(row, target);
              }
            : undefined
        }
      />
      {table.truncated && (
        <p className="text-xs text-muted-foreground">{t("factory.ownerIntelligence.onlyTheFirstRowsAreListedOpen")}</p>
      )}
      {clickable && (
        <p className="text-xs text-muted-foreground print:hidden">
          {t("factory.ownerIntelligence.selectARowToSeeTheRecords")}
        </p>
      )}
    </div>
  );
}
