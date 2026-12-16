import { defined } from "@shared/defined";
import type { UniversalExcelColumn } from "@shared/universal-excel/engine";
/**
 * Excel export builders for the Factory Daybook.
 *
 * Extracted verbatim from FactoryDaybook.tsx: both helpers keep the exact
 * column order, widths and sheet names the page shipped with, so
 * downstream spreadsheets keep parsing. Toast messaging stays with the caller -
 * these functions only build and write the workbook.
 */
import { exportOperationalWorkbook } from "@/lib/operationalExcelExport";
import { formatDaybookDescription, formatTxType } from "./daybookUtils";
import type { DaybookEntry } from "./types";
import { loadDaybookVoucherLines } from "./loadDaybookVoucherLines";
import { exportFileName } from "@/lib/exportFile";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { daybookViewAmount } from "./daybookViewMoney";

type FormatDisplayDate = (value: string) => string;

export interface DaybookExportResult {
  fileName: string;
  rowCount: number;
}

/** Summary export: one row per daybook entry, single "Factory Daybook" sheet. */
const summaryColumns: UniversalExcelColumn[] = [
  { key: "Date", header: "Date", width: 12 },
  { key: "Type", header: "Type", width: 22 },
  { key: "Description", header: "Description", width: 40 },
  { key: "Currency", header: "Currency", width: 10 },
  { key: "Amount", header: "Amount", type: "money", currencyKey: "Currency", width: 15 },
  { key: "FX Rate", header: "FX Rate", type: "decimal", width: 12, numFmt: "0.000000" },
  {
    key: "Amount (USD)",
    header: "Amount (USD)",
    type: "money",
    numberFormatOptions: { currencyCode: "USD" },
    width: 17,
  },
  { key: "Optional", header: "Optional", width: 10 },
];

const detailColumns = [
  { key: "Date", header: "Date", width: 12 },
  { key: "Type", header: "Type", width: 22 },
  { key: "Description", header: "Description", width: 40 },
  { key: "Currency", header: "Currency", width: 10 },
  { key: "Amount", header: "Amount", type: "money" as const, currencyKey: "Currency", width: 15 },
  {
    key: "Amount (USD)",
    header: "Amount (USD)",
    type: "money" as const,
    numberFormatOptions: { currencyCode: "USD" },
    width: 15,
  },
  { key: "Optional", header: "Optional", width: 10 },
  { key: "Account Name", header: "Account Name", width: 30 },
  { key: "Debit", header: "Debit", type: "money" as const, width: 15 },
  { key: "Credit", header: "Credit", type: "money" as const, width: 15 },
];

/** Preserve all native and historical USD fields; append a separately labeled viewing equivalent. */
function viewingColumns(columns: UniversalExcelColumn[], projection?: UsdReportProjection): UniversalExcelColumn[] {
  if (!projection || projection.currencyCode === "USD") return columns;
  return [
    ...columns,
    {
      key: "View equivalent",
      header: `View equivalent (${projection.currencyCode})`,
      type: "money",
      numberFormatOptions: { currencyCode: projection.currencyCode },
      width: 20,
    },
  ];
}

function viewingValue(entry: DaybookEntry, projection?: UsdReportProjection) {
  return projection && projection.currencyCode !== "USD"
    ? { "View equivalent": daybookViewAmount(entry, projection) }
    : {};
}

export async function exportFactoryDaybookSummary(
  entries: DaybookEntry[],
  formatDisplayDate: FormatDisplayDate,
  projection?: UsdReportProjection
): Promise<DaybookExportResult> {
  const exportData = entries.map((e) => ({
    Date: formatDisplayDate(e.txDate + "T00:00:00"),
    Type: formatTxType(e.txType),
    Description: formatDaybookDescription(e),
    Currency: e.currencyCode,
    Amount: parseFloat(e.amountCurrency || "0"),
    "FX Rate": parseFloat(e.fxRateToUsd || "1"),
    "Amount (USD)": parseFloat(e.amountUsd || "0"),
    ...viewingValue(e, projection),
    Optional: e.optional ? "Yes" : "No",
  }));
  const fileName = exportFileName("factory daybook", "xlsx");
  await exportOperationalWorkbook({
    title: "Factory Daybook",
    fileName,
    sheets: [
      {
        name: "Factory Daybook",
        columns: viewingColumns(summaryColumns, projection),
        rows: exportData,
      },
    ],
  });
  return { fileName, rowCount: entries.length };
}

type DetailRow = {
  Date: string;
  Type: string;
  Description: string;
  Currency: string;
  Amount: number;
  "Amount (USD)": number;
  "View equivalent"?: number | null;
  Optional: string;
  "Account Name": string;
  Debit: number | "";
  Credit: number | "";
};

function groupDetailRowsByType(detailedData: DetailRow[]) {
  const dataByType: Record<string, DetailRow[]> = {};
  for (const row of detailedData) {
    if (!dataByType[row.Type]) dataByType[row.Type] = [];
    dataByType[row.Type].push(row);
  }
  return dataByType;
}

/**
 * Detailed export: voucher-backed entries are expanded into their debit/credit
 * lines (one sheet per transaction type). Incomplete voucher evidence fails
 * closed: a detailed ledger must never silently present summary-only values.
 */
export async function exportFactoryDaybookDetailed(
  entries: DaybookEntry[],
  formatDisplayDate: FormatDisplayDate,
  projection?: UsdReportProjection
): Promise<DaybookExportResult> {
  const detailedData: DetailRow[] = [];
  const voucherLines = await loadDaybookVoucherLines(entries);

  for (const entry of entries) {
    const isVoucherBacked = entry.referenceTable === "vouchers" && !!entry.referenceId;
    const baseRow = {
      Date: formatDisplayDate(entry.txDate + "T00:00:00"),
      Type: formatTxType(entry.txType),
      Description: formatDaybookDescription(entry),
      Currency: entry.currencyCode,
      Amount: parseFloat(entry.amountCurrency || "0"),
      "Amount (USD)": parseFloat(entry.amountUsd || "0"),
      ...viewingValue(entry, projection),
      Optional: entry.optional ? "Yes" : "No",
    };
    if (isVoucherBacked && entry.referenceId) {
      const rows = defined(voucherLines.get(entry.referenceId), "loaded voucher lines");
      for (const ve of rows) {
        detailedData.push({
          ...baseRow,
          "Account Name": ve.accountName || "",
          Debit: Number(ve.debitAmount || 0) > 0 ? Number(ve.debitAmount) : "",
          Credit: Number(ve.creditAmount || 0) > 0 ? Number(ve.creditAmount) : "",
        });
      }
      continue;
    }
    detailedData.push({ ...baseRow, "Account Name": "", Debit: "", Credit: "" });
  }

  const dataByType = groupDetailRowsByType(detailedData);
  const sheets = Object.keys(dataByType)
    .sort()
    .map((type) => ({
      name: type.substring(0, 31).replace(/[^a-z0-9 _-]/gi, "_"),
      columns: viewingColumns(detailColumns, projection),
      rows: dataByType[type],
    }));
  const fileName = exportFileName("factory daybook detailed", "xlsx");
  await exportOperationalWorkbook({
    title: "Factory Daybook — Detailed",
    fileName,
    sheets: sheets.length
      ? sheets
      : [{ name: "Factory Daybook Detail", columns: viewingColumns(detailColumns, projection), rows: [] }],
  });
  return { fileName, rowCount: detailedData.length };
}
