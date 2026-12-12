import { erpReportFileName, exportErpReportRowsExcel } from "@/erp-core";
import { buildDetailedDaybookRows } from "@/lib/daybook-export";
import type { Voucher } from "./types";
import { historicalLedgerExportColumns } from "@/lib/historicalLedgerExportColumns";

interface DaybookExportOptions {
  /** Operational (routine-accounting) filtered view: sheet and file names say so. */
  operationalFiltered: boolean;
  formatDisplayDate: (date: string | Date) => string;
  projection?: { currencyCode: string; amount: (value: string | number | null | undefined) => number | null };
}

export async function exportDaybookSummary(
  vouchers: Voucher[],
  { operationalFiltered, formatDisplayDate, projection }: DaybookExportOptions
) {
  const data = vouchers.map((v) => ({
    "Voucher Number": v.voucherNumber,
    Date: formatDisplayDate(v.voucherDate),
    Type: v.voucherType,
    Description: v.description || "",
    "Total Amount": projection ? projection.amount(v.totalAmount) : v.totalAmount,
    Optional: v.optional ? "Yes" : "No",
  }));
  await exportErpReportRowsExcel({
    rows: data,
    sheetName: operationalFiltered ? "Operational Filtered" : "Daybook",
    fileName: erpReportFileName(operationalFiltered ? "Operational_Filtered_Daybook" : "Daybook", "xlsx"),
    universalDesign: true,
    columnTypes: { "Total Amount": "money" },
    columnFormats: { "Total Amount": { numberFormatOptions: { currencyCode: projection?.currencyCode ?? "USD" } } },
  });
}

/** Writes the detailed export workbook and returns the exported detail rows. */
export async function exportDaybookDetail(
  vouchers: Voucher[],
  { operationalFiltered, formatDisplayDate, projection }: DaybookExportOptions
): Promise<ReturnType<typeof buildDetailedDaybookRows>> {
  const detailRows = buildDetailedDaybookRows(vouchers as unknown as Array<Record<string, unknown>>, formatDisplayDate);
  const showDisplay = projection != null && projection.currencyCode !== "USD";
  // Keep native and historical USD cells intact. Add only explicitly labelled equivalents.
  const displayBase = (row: Record<string, unknown>, side: "Debit" | "Credit") => {
    const base = row["Historical Base " + side];
    const native = row.Currency === "USD" ? row["Native " + side] : undefined;
    const value = base == null || base === "" ? native : base;
    return typeof value === "string" || typeof value === "number" ? (projection?.amount(value) ?? null) : null;
  };
  const rows = showDisplay
    ? detailRows.map((row) => ({
        ...row,
        "Display Currency": projection.currencyCode,
        "Display Debit": displayBase(row, "Debit"),
        "Display Credit": displayBase(row, "Credit"),
      }))
    : detailRows;
  await exportErpReportRowsExcel({
    rows,
    sheetName: operationalFiltered ? "Operational Detail Filtered" : "Daybook Detail",
    fileName: erpReportFileName(operationalFiltered ? "Operational_Filtered_Detail" : "Daybook_Detail", "xlsx"),
    universalDesign: true,
    ...historicalLedgerExportColumns,
    ...(showDisplay
      ? {
          columnTypes: {
            ...historicalLedgerExportColumns.columnTypes,
            "Display Debit": "money" as const,
            "Display Credit": "money" as const,
          },
          columnFormats: {
            ...historicalLedgerExportColumns.columnFormats,
            "Display Debit": { numberFormatOptions: { currencyCode: projection.currencyCode } },
            "Display Credit": { numberFormatOptions: { currencyCode: projection.currencyCode } },
          },
        }
      : {}),
  });
  return rows;
}
