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
import { factoryBooksText } from "@/i18n/catalog/factory-books";

type FormatDisplayDate = (value: string) => string;

export interface DaybookExportResult {
  fileName: string;
  rowCount: number;
}

/** Summary export: one row per daybook entry, single "Factory Daybook" sheet. */
const summaryColumns: UniversalExcelColumn[] = [
  {
    key: "Date",
    get header() {
      return factoryBooksText("factory-books.date");
    },
    width: 12,
  },
  {
    key: "Type",
    get header() {
      return factoryBooksText("factory-books.type");
    },
    width: 22,
  },
  {
    key: "Description",
    get header() {
      return factoryBooksText("factory-books.description");
    },
    width: 40,
  },
  {
    key: "Currency",
    get header() {
      return factoryBooksText("factory-books.currency");
    },
    width: 10,
  },
  {
    key: "Amount",
    get header() {
      return factoryBooksText("factory-books.amount2");
    },
    type: "money",
    currencyKey: "Currency",
    width: 15,
  },
  {
    key: "FX Rate",
    get header() {
      return factoryBooksText("factory-books.fxRate");
    },
    type: "decimal",
    width: 12,
    numFmt: "0.000000",
  },
  {
    key: "Amount (USD)",
    get header() {
      return factoryBooksText("factory-books.amountUsd");
    },
    type: "money",
    numberFormatOptions: { currencyCode: "USD" },
    width: 17,
  },
  {
    key: "Optional",
    get header() {
      return factoryBooksText("factory-books.optional");
    },
    width: 10,
  },
];

const detailColumns = [
  {
    key: "Date",
    get header() {
      return factoryBooksText("factory-books.date");
    },
    width: 12,
  },
  {
    key: "Type",
    get header() {
      return factoryBooksText("factory-books.type");
    },
    width: 22,
  },
  {
    key: "Description",
    get header() {
      return factoryBooksText("factory-books.description");
    },
    width: 40,
  },
  {
    key: "Currency",
    get header() {
      return factoryBooksText("factory-books.currency");
    },
    width: 10,
  },
  {
    key: "Amount",
    get header() {
      return factoryBooksText("factory-books.amount2");
    },
    type: "money" as const,
    currencyKey: "Currency",
    width: 15,
  },
  {
    key: "Amount (USD)",
    get header() {
      return factoryBooksText("factory-books.amountUsd");
    },
    type: "money" as const,
    numberFormatOptions: { currencyCode: "USD" },
    width: 15,
  },
  {
    key: "Optional",
    get header() {
      return factoryBooksText("factory-books.optional");
    },
    width: 10,
  },
  {
    key: "Account Name",
    get header() {
      return factoryBooksText("factory-books.accountName");
    },
    width: 30,
  },
  {
    key: "Debit",
    get header() {
      return factoryBooksText("factory-books.debit");
    },
    type: "money" as const,
    width: 15,
  },
  {
    key: "Credit",
    get header() {
      return factoryBooksText("factory-books.credit");
    },
    type: "money" as const,
    width: 15,
  },
];

/** Preserve all native and historical USD fields; append a separately labeled viewing equivalent. */
function viewingColumns(columns: UniversalExcelColumn[], projection?: UsdReportProjection): UniversalExcelColumn[] {
  if (!projection || projection.currencyCode === "USD") return columns;
  return [
    ...columns,
    {
      key: "View equivalent",
      header: factoryBooksText("factory-books.viewEquivalent2", { currencyCode: String(projection.currencyCode) }),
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
    Optional: e.optional ? factoryBooksText("factory-books.yes") : factoryBooksText("factory-books.no"),
  }));
  const fileName = exportFileName("factory daybook", "xlsx");
  await exportOperationalWorkbook({
    title: factoryBooksText("factory-books.factoryDaybook"),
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
      Optional: entry.optional ? factoryBooksText("factory-books.yes") : factoryBooksText("factory-books.no"),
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
    title: factoryBooksText("factory-books.factoryDaybookDetailed"),
    fileName,
    sheets: sheets.length
      ? sheets
      : [{ name: "Factory Daybook Detail", columns: viewingColumns(detailColumns, projection), rows: [] }],
  });
  return { fileName, rowCount: detailedData.length };
}
