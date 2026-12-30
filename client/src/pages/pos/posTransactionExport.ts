// Extracted from ./POS.tsx: the single-transaction Excel export.
import { XL } from "@shared/reportColors";
import type { ExcelJS } from "@/lib/excelHelper";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import { getErrorDetails } from "@shared/errorUtils";
import type { PosEditVoucher, PosToast, SaleRow } from "./pos-components/posTypes";
import { posText } from "@/i18n/catalog/pos";
import { posDisplayProfit, posProfitCurrency, sumPosDisplayAmounts } from "./utils/posCalculations";
import { getAppDate } from "@/lib/queryClientGetAppDate";

export async function exportPosTransaction({
  rows,
  toast,
  editVoucher,
  editVoucherId,
  currencyCode = "USD",
  exchangeRate = null,
}: {
  rows: SaleRow[];
  toast: PosToast;
  editVoucher?: PosEditVoucher | null;
  editVoucherId?: string;
  currencyCode?: string;
  exchangeRate?: number | null;
}) {
  const validRows = rows.filter((r) => r.stockItemId && r.quantity > 0);
  if (validRows.length === 0) {
    toast({
      title: posText("pos.posTransactionExport.nothingToExport"),
      description: posText("pos.posTransactionExport.noItemsInThisTransaction"),
      variant: "destructive",
    });
    return;
  }
  try {
    const { default: ExcelJS } = await import("exceljs");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Transaction");
    const profitCurrency = posProfitCurrency(currencyCode, exchangeRate);

    writePosTransactionHeader(ws, currencyCode, profitCurrency);

    // ── Data rows ────────────────────────────────────────────────────────────
    validRows.forEach((row, i) => {
      const rateUSD = row.rateUSD ?? row.rate;
      const plBale = posDisplayProfit(rateUSD, row.configuredPrice, 1, currencyCode, exchangeRate);
      const totalPL = posDisplayProfit(rateUSD, row.configuredPrice, row.quantity, currencyCode, exchangeRate);
      const dataRow = ws.addRow([
        i + 1,
        row.itemName,
        row.stockItemCode,
        row.quantity,
        row.rate,
        row.amount,
        plBale,
        totalPL,
      ]);
      // Colour negative P/L rows red
      if (plBale !== null && plBale < 0) {
        dataRow.getCell(7).font = { color: { argb: XL.danger } };
        dataRow.getCell(8).font = { color: { argb: XL.danger } };
      }
    });

    // ── Totals row ───────────────────────────────────────────────────────────
    const totalQty = validRows.reduce((s, r) => s + r.quantity, 0);
    const totalAmt = sumPosDisplayAmounts(validRows);
    const profitRows = validRows.map((row) =>
      posDisplayProfit(row.rateUSD ?? row.rate, row.configuredPrice, row.quantity, currencyCode, exchangeRate)
    );
    const totalTPL = profitRows.some((amount) => amount === null)
      ? null
      : sumPosDisplayAmounts(profitRows.map((amount) => ({ amount: amount ?? 0 })));

    const totRow = ws.addRow(["", "TOTAL", "", totalQty, "", totalAmt, "", totalTPL]);
    totRow.font = { bold: true };
    totRow.eachCell((cell) => {
      cell.border = { top: { style: "thin", color: { argb: XL.faint } } };
    });

    // ── Download ─────────────────────────────────────────────────────────────
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const dateStr = editVoucher?.voucherDate?.slice(0, 10) ?? getAppDate();
    const num = editVoucher?.voucherNumber ?? editVoucherId ?? "txn";
    downloadBlob(blob, exportFileName(`transaction ${num}`, "xlsx", { date: dateStr }));
  } catch (err) {
    toast({
      title: posText("pos.posTransactionExport.exportFailed"),
      description: getErrorDetails(err).optionalMessage,
      variant: "destructive",
    });
  }
}

function writePosTransactionHeader(ws: ExcelJS.Worksheet, currencyCode: string, profitCurrency: string) {
  // ── Header row ──────────────────────────────────────────────────────────
  const headerRow = ws.addRow([
    "#",
    "Item",
    "Code",
    "Qty",
    `Rate (${currencyCode})`,
    `Amt (${currencyCode})`,
    `P/L (${profitCurrency})`,
    `T.P/L (${profitCurrency})`,
  ]);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.line } };
    cell.border = {
      bottom: { style: "thin", color: { argb: XL.faint } },
    };
    cell.alignment = { horizontal: "center" };
  });

  // ── Column widths ────────────────────────────────────────────────────────
  ws.getColumn(1).width = 5; // #
  ws.getColumn(2).width = 30; // Item
  ws.getColumn(3).width = 14; // Code
  ws.getColumn(4).width = 8; // Qty
  ws.getColumn(5).width = 10; // Rate
  ws.getColumn(6).width = 12; // Amt
  ws.getColumn(7).width = 10; // P/L
  ws.getColumn(8).width = 18; // T.P/L
  ws.getColumn(5).numFmt = excelNumberFormat("unit-price", { currencyCode });
  ws.getColumn(6).numFmt = excelNumberFormat("money", { currencyCode });
  ws.getColumn(7).numFmt = excelNumberFormat("money", { currencyCode: profitCurrency });
  ws.getColumn(8).numFmt = excelNumberFormat("money", { currencyCode: profitCurrency });
}
