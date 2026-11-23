// Extracted from ./handleGetStatsNetPositionExcelStep1.ts
import ExcelJS from "exceljs";
import { type NetPositionAccount, round2 } from "../../netPositionHelper";
import type { handleGetStatsNetPositionExcelStep1Part1 } from "./handleGetStatsNetPositionExcelStep1Part1";

export async function handleGetStatsNetPositionExcelStep1Part2({
  forUsTotal,
  onUsTotal,
  equityContribution,
  companyName,
  forUsAccounts,
  fromDate,
  toDate,
  onUsAccounts,
  parties,
}: Pick<
  Extract<Awaited<ReturnType<typeof handleGetStatsNetPositionExcelStep1Part1>>, { done: false }>,
  | "forUsTotal"
  | "onUsTotal"
  | "equityContribution"
  | "companyName"
  | "forUsAccounts"
  | "fromDate"
  | "toDate"
  | "onUsAccounts"
  | "parties"
>) {
  const netPosition = round2(forUsTotal - onUsTotal + equityContribution);
  forUsTotal = round2(forUsTotal);
  onUsTotal = round2(onUsTotal);

  // ── 5. Build Excel ────────────────────────────────────────────────────
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.default.Workbook();
  wb.creator = companyName;
  wb.created = new Date();

  const DARK_GREEN = "FF1A6B3C";
  const DARK_RED = "FF8B1A1A";
  const DARK_NAVY = "FF1F3864";
  const LIGHT_GREEN = "FFE8F5E9";
  const LIGHT_RED = "FFFDECEA";
  const ALT_ROW = "FFF5F5F5";
  const NUM_FMT = "#,##0.00";

  const currency = (n: number) =>
    `$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;

  // ── Sheet 1: Summary ──────────────────────────────────────────────────
  // ── Merge stock accounts into one combined Inventory line (Excel) ────────
  {
    const isStockEntry = (a: NetPositionAccount) => {
      const nl = (a.name || "").toLowerCase();
      const cat = (a.category || "").toLowerCase();
      return cat === "inventory" || nl.includes("stock in hand") || nl.includes("stock on floor");
    };
    const stockEntries = forUsAccounts.filter(isStockEntry);
    if (stockEntries.length > 1) {
      const combined = round2(stockEntries.reduce((s: number, a) => s + (a.value || 0), 0));
      for (let i = forUsAccounts.length - 1; i >= 0; i--) {
        if (isStockEntry(forUsAccounts[i])) forUsAccounts.splice(i, 1);
      }
      if (combined > 0) {
        forUsAccounts.push({
          name: "Stock In Hand / Stock on Floor",
          code: "COMPUTED",
          value: combined,
          category: "Inventory",
        });
      }
    } else if (stockEntries.length === 1 && stockEntries[0].name !== "Stock In Hand / Stock on Floor") {
      stockEntries[0].name = "Stock In Hand / Stock on Floor";
    }
  }

  const ws1 = wb.addWorksheet("Net Position Summary");
  ws1.columns = [
    { key: "label", width: 35 },
    { key: "value", width: 22 },
    { key: "note", width: 40 },
  ];

  const addTitle = (ws: ExcelJS.Worksheet, text: string, argb: string) => {
    const row = ws.addRow([text]);
    row.height = 28;
    const cell = row.getCell(1);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 14 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
    cell.alignment = { vertical: "middle" };
    ws.mergeCells(`A${row.number}:C${row.number}`);
  };

  const addSubheader = (ws: ExcelJS.Worksheet, text: string, argb: string) => {
    const row = ws.addRow([text]);
    row.height = 18;
    const cell = row.getCell(1);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
    ws.mergeCells(`A${row.number}:C${row.number}`);
  };

  addTitle(ws1, `${companyName} — Net Position Report`, DARK_NAVY);

  const dateRange =
    fromDate && toDate
      ? `${fromDate} to ${toDate}`
      : fromDate
        ? `From ${fromDate}`
        : toDate
          ? `Up to ${toDate}`
          : "All Time";
  const metaRow = ws1.addRow([`Date Range: ${dateRange}`, "", `Generated: ${new Date().toLocaleDateString()}`]);
  metaRow.getCell(1).font = { italic: true, color: { argb: "FF555555" } };
  metaRow.getCell(3).font = { italic: true, color: { argb: "FF555555" } };
  metaRow.getCell(3).alignment = { horizontal: "right" };
  ws1.addRow([]);

  // Formula banner
  addSubheader(ws1, "Net Position Formula", DARK_NAVY);
  const formulaRow = ws1.addRow(["What We Have  −  What We Owe  =  Net Position"]);
  ws1.mergeCells(`A${formulaRow.number}:C${formulaRow.number}`);
  formulaRow.getCell(1).font = { bold: true, size: 12 };
  formulaRow.height = 20;

  ws1.addRow([]);

  // Summary table
  const sumHeaders = ws1.addRow(["Category", "Amount (USD)", "Notes"]);
  sumHeaders.height = 18;
  sumHeaders.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK_NAVY } };
    cell.alignment = { horizontal: "center" };
  });

  const haveRow = ws1.addRow([
    "What We Have (Total Assets)",
    currency(round2(forUsTotal)),
    `${forUsAccounts.length} accounts`,
  ]);
  haveRow.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_GREEN } };
  haveRow.getCell(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_GREEN } };
  haveRow.getCell(3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_GREEN } };
  haveRow.getCell(1).font = { bold: true, color: { argb: DARK_GREEN } };
  haveRow.getCell(2).font = { bold: true, color: { argb: DARK_GREEN } };
  haveRow.getCell(2).alignment = { horizontal: "right" };

  const oweRow = ws1.addRow([
    "What We Owe (Total Liabilities)",
    currency(round2(onUsTotal)),
    `${onUsAccounts.length} accounts`,
  ]);
  oweRow.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_RED } };
  oweRow.getCell(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_RED } };
  oweRow.getCell(3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_RED } };
  oweRow.getCell(1).font = { bold: true, color: { argb: DARK_RED } };
  oweRow.getCell(2).font = { bold: true, color: { argb: DARK_RED } };
  oweRow.getCell(2).alignment = { horizontal: "right" };

  const netArgb = netPosition >= 0 ? DARK_GREEN : DARK_RED;
  const netBgArgb = netPosition >= 0 ? "FFD4EDDA" : "FFF8D7DA";
  const netRow = ws1.addRow([
    "Net Position",
    currency(round2(netPosition)),
    netPosition >= 0 ? "We have more than we owe" : "We owe more than we have",
  ]);
  [1, 2, 3].forEach((col) => {
    const cell = netRow.getCell(col);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: netBgArgb } };
    cell.font = { bold: true, size: 13, color: { argb: netArgb } };
  });
  netRow.getCell(2).alignment = { horizontal: "right" };
  netRow.height = 22;

  ws1.addRow([]);

  // Amounts not yet in the ledger: shown for information, not in the totals above.
  if (parties.notInLedger.lines.length > 0) {
    addSubheader(ws1, "Not yet in the ledger (not included in the net position)", DARK_NAVY);
    for (const line of parties.notInLedger.lines) {
      const r = ws1.addRow([line.label, currency(round2(line.value)), `${line.count} items`]);
      r.getCell(2).alignment = { horizontal: "right" };
      r.getCell(1).font = { italic: true };
    }
    ws1.addRow([]);
  }
  return {
    wb,
    DARK_GREEN,
    DARK_RED,
    LIGHT_GREEN,
    LIGHT_RED,
    ALT_ROW,
    NUM_FMT,
    currency,
    ws1,
    addSubheader,
    dateRange,
    forUsTotal,
    onUsTotal,
  };
}
