import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";

import { ReportExportMenu, REPORT_EXPORT_LABELS, type ReportExportOption } from "@/components/export/ReportExportMenu";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { decideLegacyCan, type CanResult, type LegacyPermissionRow } from "@/hooks/useCan";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { accessQueryPolicy } from "@/lib/queryPolicies";
import { exportFileName, type ExportFileNameOptions } from "@/lib/exportFile";
import type { AccessControlResource } from "@shared/accessControlV2";
import type { UniversalExcelColumn } from "@shared/universal-excel/engine";
import type { ExcelNumberFormatKind, ExcelNumberFormatOptions } from "@shared/universal-excel/numberFormats";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

export type RowsExportValue = string | number | boolean | null | undefined;

export interface RowsExportColumn<Row> {
  header: string;
  // Method syntax keeps sheets of different row types assignable to `extraSheets`.
  value(row: Row): RowsExportValue;
  /** Legacy number stays decimal; explicit kinds distinguish counts, money and FX. */
  type?: "text" | "number" | ExcelNumberFormatKind;
  numberFormatOptions?: ExcelNumberFormatOptions;
  /** Actual currency of each row in a mixed-currency money column. */
  currency?(row: Row): string | null | undefined;
  footerCurrencyCode?: string;
}

export interface RowsExportSheet<Row> {
  name: string;
  rows: readonly Row[];
  columns: readonly RowsExportColumn<Row>[];
  /** A total row the page shows under the table, one value per column. */
  footer?: readonly RowsExportValue[];
}

export interface RowsExportMenuProps<Row> {
  /** Workbook title and the subject of the file name (`subject_YYYY-MM-DD.xlsx`). */
  title: string;
  /** The rows the page shows under its current filters, in display order. */
  rows: readonly Row[];
  columns: readonly RowsExportColumn<Row>[];
  /** The page's total row, one value per column (blank cells as null). */
  footer?: readonly RowsExportValue[];
  /** Further tables on the same page, written as extra worksheets. */
  extraSheets?: readonly RowsExportSheet<unknown>[];
  sheetName?: string;
  /** Only set if unqualified monetary columns share this actual currency. */
  currencyCode?: string;
  /** Business resource the page belongs to; export is checked against it. */
  resource: AccessControlResource;
  /** Reported period, used in the file name. */
  period?: Pick<ExportFileNameOptions, "from" | "to">;
  /** Active filters, written above the table ("Location: Main"). */
  filters?: readonly { label: string; value: string }[];
  disabled?: boolean;
  size?: "default" | "sm";
  variant?: "outline" | "secondary" | "ghost";
  className?: string;
  "data-testid"?: string;
}

/**
 * Permission used by every client-side list/report Excel export: the same
 * check the Suppliers export uses (`export` action + the `exp_excel` feature).
 */
export function useCanExportExcel(resource: AccessControlResource): CanResult {
  // Same decision as useCan(resource, "export", { legacyAllowed: true, featureKey: "exp_excel" }),
  // but without a company provider (standalone panels, tests) the menu is simply hidden.
  const selectedCompany = useOptionalCompany()?.selectedCompany ?? null;
  const companyId = selectedCompany?.id ?? null;
  const role = selectedCompany?.role ?? null;
  const needsPermissions = !!companyId && !!role && !hasRolePermission(role, "system.admin");
  const permissions = useQuery<LegacyPermissionRow[]>({
    queryKey: companyQueryKey("/api/my-permissions", companyId ?? undefined),
    ...accessQueryPolicy,
    enabled: needsPermissions,
  });
  return decideLegacyCan({
    role,
    companyId,
    resource,
    action: "export",
    legacyAllowed: true,
    featureKey: "exp_excel",
    permissions: permissions.data,
    permissionsReady: permissions.isSuccess,
    permissionsError: permissions.isError,
  });
}

function numericInput(value: RowsExportValue): unknown {
  if (typeof value !== "string") return value;
  const raw = value.trim();
  return /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw) ? raw.replaceAll(",", "") : raw;
}

function parseNumericCell(value: RowsExportValue, type: RowsExportColumn<unknown>["type"]): number | null {
  const raw = numericInput(value);
  if (type === "number" && typeof raw === "string" && ["", "-", "—", "N/A"].includes(raw)) return null;
  const valid =
    typeof raw === "number" || (typeof raw === "string" && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw));
  const parsed = valid ? Number(raw) : NaN;
  if (!Number.isFinite(parsed)) throw new Error("Invalid numeric Excel export value");
  if (type === "count" && !Number.isSafeInteger(parsed)) throw new Error("Invalid numeric Excel export value");
  return parsed;
}

function toCell(value: RowsExportValue, type: RowsExportColumn<unknown>["type"]): unknown {
  if (value === null || value === undefined || value === "") return null;
  if (type && type !== "text") return parseNumericCell(value, type);
  if (type === "text") return String(value);
  return typeof value === "number" || typeof value === "boolean" ? value : String(value);
}

function columnType(type: RowsExportColumn<unknown>["type"]): UniversalExcelColumn["type"] {
  if (type === "count") return "integer";
  if (type === "money" || type === "unit-price") return "money";
  if (type === "percentage" || type === "text") return type;
  return type ? "decimal" : "auto";
}

/** Converts page rows into a strict universal-Excel table sheet (exported for tests). */
export function buildRowsExportSheet<Row>(sheet: RowsExportSheet<Row>) {
  const columns: UniversalExcelColumn[] = sheet.columns.map((column, index) => ({
    key: `c${index}`,
    header: column.header,
    type: columnType(column.type),
    width:
      column.type === "money" || column.type === "unit-price" ? 20 : column.type && column.type !== "text" ? 16 : 22,
    numberFormat: column.type === "number" || column.type === "text" ? undefined : column.type,
    numberFormatOptions: column.numberFormatOptions,
    currencyKey: column.currency ? `c${index}_currency` : undefined,
  }));
  const rows = sheet.rows.map((row) => {
    const record: Record<string, unknown> = {};
    sheet.columns.forEach((column, index) => {
      record[`c${index}`] = toCell(column.value(row), column.type);
      if (column.currency) record[`c${index}_currency`] = column.currency(row);
    });
    return record;
  });
  const footer: Record<string, unknown> | undefined = sheet.footer ? {} : undefined;
  if (footer) {
    sheet.columns.forEach((column, index) => {
      footer[`c${index}`] = toCell(sheet.footer?.[index], column.type);
      if (column.currency) footer[`c${index}_currency`] = column.footerCurrencyCode;
    });
  }
  return { name: sheet.name, columns, rows, footer };
}

/**
 * The standard Export menu for list and report pages that build the file from
 * rows they already have. Hidden for users who may not export Excel.
 */
/**
 * A worksheet name Excel accepts: no \\ / * ? : [ ], no leading or trailing apostrophe, at most 31 characters,
 * and unique (case-insensitive) within the workbook. Labels such as "Average Profit / Bale" are made safe here
 * instead of failing the whole export.
 */
export function excelSheetName(name: string, used: Set<string>): string {
  const cleaned =
    name
      .replace(/[\\/*?:[\]]/g, "-")
      .replace(/^'+|'+$/g, "")
      .trim() || "Sheet";
  let candidate = cleaned.slice(0, 31);
  for (let n = 2; used.has(candidate.toLowerCase()); n += 1) {
    const suffix = ` (${n})`;
    candidate = cleaned.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export function RowsExportMenu<Row>({
  title,
  rows,
  columns,
  footer,
  extraSheets = [],
  sheetName,
  currencyCode,
  resource,
  period,
  filters,
  disabled,
  size = "sm",
  variant,
  className,
  "data-testid": testId = "button-export-menu",
}: RowsExportMenuProps<Row>) {
  const { t } = useModuleTranslation(panelsCatalog);
  const { toast } = useToast();
  const access = useCanExportExcel(resource);
  const [busy, setBusy] = useState(false);
  if (!access.allowed) return null;

  const exportExcel = async () => {
    setBusy(true);
    try {
      const { exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
      const usedNames = new Set<string>();
      const mainSheet = buildRowsExportSheet({
        name: excelSheetName(sheetName ?? title, usedNames),
        rows,
        columns,
        footer,
      });
      await exportOperationalWorkbook({
        title,
        fileName: exportFileName(title, "xlsx", period ?? {}),
        filters,
        currencyCode,
        sheets: [
          mainSheet,
          ...extraSheets.map((sheet) =>
            buildRowsExportSheet({ ...sheet, name: excelSheetName(sheet.name, usedNames) })
          ),
        ],
      });
    } catch (error) {
      toast({
        title: t("panels.exportFailed"),
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const options: ReportExportOption[] = [
    { id: "excel", kind: "excel", label: REPORT_EXPORT_LABELS.excel, onSelect: exportExcel },
  ];

  return (
    <ReportExportMenu
      options={options}
      busy={busy}
      disabled={disabled || (rows.length === 0 && extraSheets.every((sheet) => sheet.rows.length === 0))}
      size={size}
      variant={variant}
      className={className}
      data-testid={testId}
    />
  );
}
