// Extracted from ./useExportAccountsSectionState.ts
import { XL } from "@shared/reportColors";
import { settingsExportsText } from "@/i18n/catalog/settings-exports";
import { formatDate } from "@/lib/format";
import type { ExcelJS } from "@/lib/excelHelper";

export interface AccountTransactionRow {
  debitAmount?: string | number | null;
  creditAmount?: string | number | null;
  voucherDate?: string | null;
  voucherNumber?: string | null;
  voucherType?: string | null;
  narration?: string | null;
  voucherDescription?: string | null;
}

type AccountSheetChunk = {
  baseName: string;
  part: number;
  totalParts: number;
  txnsChunk: AccountTransactionRow[];
  startBalance: number;
};

/** Excel allows 31 characters, forbids some of them, and refuses two sheets with the same name in any case. */
function uniqueSheetName(wb: ExcelJS.Workbook, rawName: string): string {
  const name = rawName.replace(/[\\/?*[\]:]/g, "").substring(0, 31);
  const used = new Set(wb.worksheets.map((sheet) => sheet.name.toLowerCase()));
  let candidate = name;
  for (let copy = 2; used.has(candidate.toLowerCase()); copy++) {
    const suffix = ` (${copy})`;
    candidate = name.substring(0, 31 - suffix.length) + suffix;
  }
  return candidate;
}

export const MAX_ROWS_PER_SHEET = 60000;

/** Writes one account (or one part of a long one) and returns the balance it ends on. */
export function addSheetForChunk(
  wb: ExcelJS.Workbook,
  { baseName, part, totalParts, txnsChunk, startBalance }: AccountSheetChunk
): number {
  const suffix = totalParts > 1 ? ` ${part}` : "";
  const rawName = `${baseName}${suffix}`;
  const sheetName = uniqueSheetName(wb, rawName);
  const ws = wb.addWorksheet(sheetName);

  ws.columns = [
    { header: settingsExportsText("settings-exports.sheetDate"), key: "date", width: 14 },
    { header: settingsExportsText("settings-exports.sheetVoucherNo"), key: "voucherNo", width: 16 },
    { header: settingsExportsText("settings-exports.sheetType"), key: "type", width: 16 },
    { header: settingsExportsText("settings-exports.sheetDescription"), key: "description", width: 40 },
    { header: settingsExportsText("settings-exports.sheetDebit"), key: "debit", width: 14 },
    { header: settingsExportsText("settings-exports.sheetCredit"), key: "credit", width: 14 },
    { header: settingsExportsText("settings-exports.sheetBalance"), key: "balance", width: 14 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, size: 11 };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.brandSoft } };
  headerRow.alignment = { horizontal: "center" };
  let runningBalance = startBalance;
  for (const txn of txnsChunk) {
    const debit = parseFloat(String(txn.debitAmount || "0"));
    const credit = parseFloat(String(txn.creditAmount || "0"));
    runningBalance += debit - credit;
    const buildAddRowInput = () => ({
      date: formatDate(txn.voucherDate),
      voucherNo: txn.voucherNumber || "",
      type: txn.voucherType || "",
      description: txn.narration || txn.voucherDescription || "",
      debit: debit > 0 ? debit : null,
      credit: credit > 0 ? credit : null,
      balance: runningBalance,
    });
    const row = ws.addRow(buildAddRowInput());
    row.getCell("balance").font = { color: { argb: runningBalance >= 0 ? XL.success : XL.danger } };
  }

  if (txnsChunk.length > 0) {
    const totalRow = ws.addRow({
      date: "",
      voucherNo: "",
      type: "",
      description: settingsExportsText("settings-exports.sheetTotal"),
      debit: { formula: `SUM(E2:E${txnsChunk.length + 1})` },
      credit: { formula: `SUM(F2:F${txnsChunk.length + 1})` },
      balance: "",
    });
    totalRow.font = { bold: true };
    totalRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.panel } };
  }

  ["debit", "credit", "balance"].forEach((key) => {
    ws.getColumn(key).numFmt = "#,##0.00";
    ws.getColumn(key).alignment = { horizontal: "right" };
  });

  return runningBalance;
}
