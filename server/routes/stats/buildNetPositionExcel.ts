// Extracted from ./statsNetPositionRoutes.ts to keep that module under the source-size cap.
import type { Request, Response } from "express";
import { round2 } from "../../netPositionHelper";
import { computeNetPositionFigures } from "./computeNetPositionFigures";
import { createNetPositionWorkbook } from "./createNetPositionWorkbook";

export async function buildNetPositionExcel(req: Request, res: Response) {
  const netPositionFiguresResult = await computeNetPositionFigures(req, res);
  if (netPositionFiguresResult.done) return netPositionFiguresResult.value;
  const { companyId, fromDate, toDate, companyName, parties, forUsAccounts, onUsAccounts, equityContribution } =
    netPositionFiguresResult;
  let { forUsTotal, onUsTotal } = netPositionFiguresResult;
  const netPositionWorkbookResult = await createNetPositionWorkbook({
    forUsTotal,
    onUsTotal,
    equityContribution,
    companyName,
    forUsAccounts,
    fromDate,
    toDate,
    onUsAccounts,
    parties,
  });
  const { wb, DARK_GREEN, DARK_RED, LIGHT_GREEN, LIGHT_RED, ALT_ROW, NUM_FMT, currency, ws1, addSubheader, dateRange } =
    netPositionWorkbookResult;
  forUsTotal = netPositionWorkbookResult.forUsTotal;
  onUsTotal = netPositionWorkbookResult.onUsTotal;

  // Category breakdown — Assets
  addSubheader(ws1, "Assets Breakdown by Category", DARK_GREEN);
  const assetCatMap: Record<string, number> = {};
  for (const a of forUsAccounts)
    assetCatMap[a.category || "Other"] = (assetCatMap[a.category || "Other"] || 0) + a.value;
  const catHdr = ws1.addRow(["Category", "Total (USD)", ""]);
  catHdr.eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9EAD3" } };
  });
  Object.entries(assetCatMap)
    .sort((a, b) => b[1] - a[1])
    .forEach(([cat, val], i) => {
      const r = ws1.addRow([cat, currency(round2(val)), ""]);
      if (i % 2 === 1)
        r.eachCell((c) => {
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ALT_ROW } };
        });
      r.getCell(2).alignment = { horizontal: "right" };
    });

  ws1.addRow([]);

  // Category breakdown — Liabilities
  addSubheader(ws1, "Liabilities Breakdown by Category", DARK_RED);
  const liabCatMap: Record<string, number> = {};
  for (const a of onUsAccounts) liabCatMap[a.category || "Other"] = (liabCatMap[a.category || "Other"] || 0) + a.value;
  const liabHdr = ws1.addRow(["Category", "Total (USD)", ""]);
  liabHdr.eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4CCCC" } };
  });
  Object.entries(liabCatMap)
    .sort((a, b) => b[1] - a[1])
    .forEach(([cat, val], i) => {
      const r = ws1.addRow([cat, currency(round2(val)), ""]);
      if (i % 2 === 1)
        r.eachCell((c) => {
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ALT_ROW } };
        });
      r.getCell(2).alignment = { horizontal: "right" };
    });

  // ── Sheet 2: What We Have (Assets) ────────────────────────────────────
  const ws2 = wb.addWorksheet("What We Have (Assets)");
  ws2.columns = [
    { key: "name", width: 40, header: "Account Name" },
    { key: "code", width: 18, header: "Code" },
    { key: "category", width: 22, header: "Category" },
    { key: "value", width: 20, header: "Balance (USD)" },
  ];
  const ws2Hdr = ws2.getRow(1);
  ws2Hdr.height = 20;
  ws2Hdr.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK_GREEN } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });

  // Title row above headers
  ws2.spliceRows(1, 0, [`${companyName} — What We Have (Assets)  |  ${dateRange}`]);
  ws2.mergeCells("A1:D1");
  const ws2Title = ws2.getRow(1);
  ws2Title.getCell(1).font = { bold: true, color: { argb: "FFFFFFFF" }, size: 13 };
  ws2Title.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK_GREEN } };
  ws2Title.height = 24;

  const sortedAssets = [...forUsAccounts].sort((a, b) => b.value - a.value);
  sortedAssets.forEach((acc, i) => {
    const r = ws2.addRow({
      name: acc.name,
      code: acc.code || "",
      category: acc.category || "Other",
      value: round2(acc.value),
    });
    r.getCell("value").numFmt = NUM_FMT;
    r.getCell("value").alignment = { horizontal: "right" };
    if (i % 2 === 1)
      r.eachCell((c) => {
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ALT_ROW } };
      });
  });

  // Total row
  const assetTotalRow = ws2.addRow({ name: "TOTAL", code: "", category: "", value: round2(forUsTotal) });
  assetTotalRow.eachCell((c) => {
    c.font = { bold: true, color: { argb: DARK_GREEN } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_GREEN } };
  });
  assetTotalRow.getCell("value").numFmt = NUM_FMT;
  assetTotalRow.getCell("value").alignment = { horizontal: "right" };

  // ── Sheet 3: What We Owe (Liabilities) ───────────────────────────────
  const ws3 = wb.addWorksheet("What We Owe (Liabilities)");
  ws3.columns = [
    { key: "name", width: 40, header: "Account Name" },
    { key: "code", width: 18, header: "Code" },
    { key: "category", width: 22, header: "Category" },
    { key: "value", width: 20, header: "Balance (USD)" },
  ];
  ws3.spliceRows(1, 0, [`${companyName} — What We Owe (Liabilities)  |  ${dateRange}`]);
  ws3.mergeCells("A1:D1");
  const ws3Title = ws3.getRow(1);
  ws3Title.getCell(1).font = { bold: true, color: { argb: "FFFFFFFF" }, size: 13 };
  ws3Title.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK_RED } };
  ws3Title.height = 24;
  const ws3Hdr = ws3.getRow(2);
  ws3Hdr.height = 20;
  ws3Hdr.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK_RED } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });

  const sortedLiabs = [...onUsAccounts].sort((a, b) => b.value - a.value);
  sortedLiabs.forEach((acc, i) => {
    const r = ws3.addRow({
      name: acc.name,
      code: acc.code || "",
      category: acc.category || "Other",
      value: round2(acc.value),
    });
    r.getCell("value").numFmt = NUM_FMT;
    r.getCell("value").alignment = { horizontal: "right" };
    if (i % 2 === 1)
      r.eachCell((c) => {
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ALT_ROW } };
      });
  });

  const liabTotalRow = ws3.addRow({ name: "TOTAL", code: "", category: "", value: round2(onUsTotal) });
  return { done: false as const, DARK_RED, LIGHT_RED, NUM_FMT, companyId, liabTotalRow, wb };
}
