import type ExcelJS from "exceljs";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import { createWorkbook } from "../../../../excelHelper";

type InvoiceRow = Record<string, unknown>;
interface PostedTripInvoiceData {
  header: InvoiceRow;
  lines: readonly InvoiceRow[];
  charges: readonly InvoiceRow[];
}
const safe = (value: unknown) => {
  const v = String(value ?? "");
  return /^[\\s]*[=+@-]/.test(v) ? "'" + v : v;
};
const cents = (value: unknown) => Math.round(Number(value ?? 0) * 100);

function groupedLines(lines: readonly InvoiceRow[]) {
  const groups = new Map<
    string,
    { article: string; product: string; basis: string; price: number; qty: number; weight: number; total: number }
  >();
  for (const line of lines) {
    const key = JSON.stringify([line.articleCode, line.productName, line.pricingMode, line.unitPrice]);
    const group = groups.get(key) ?? {
      article: String(line.articleCode ?? ""),
      product: String(line.productName ?? ""),
      basis: String(line.pricingMode ?? ""),
      price: Number(line.unitPrice ?? 0),
      qty: 0,
      weight: 0,
      total: 0,
    };
    group.qty += 1;
    group.weight += Number(line.weightKg ?? 0);
    group.total += cents(line.lineTotal);
    groups.set(key, group);
  }
  return [...groups.values()];
}

const BLUE = "FF1F3864";
const LIGHT = "FFF5F5F5";
const WHITE = "FFFFFFFF";
const usdMoney = (negativeStyle?: "parentheses") =>
  excelNumberFormat("money", negativeStyle ? { currencyCode: "USD", negativeStyle } : { currencyCode: "USD" });
const solid = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

function paintHeaderCell(cell: ExcelJS.Cell) {
  cell.font = { bold: true, color: { argb: WHITE } };
  cell.fill = solid(BLUE);
}

function addTitleBlock(ws: ExcelJS.Worksheet, h: InvoiceRow, orderId: number, count: number) {
  const addTitle = (text: string, rowHeight: number, size: number) => {
    const row = ws.addRow([text]);
    ws.mergeCells(row.number, 1, row.number, count);
    row.height = rowHeight;
    row.getCell(1).font = { bold: true, size, color: { argb: BLUE } };
    row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  };
  ws.addRow([]);
  addTitle(String(h.company || "DAKZO SYSTEMS"), 26, 16);
  addTitle("Commercial Invoice — Financially Finalized Trip", 23, 14);
  ws.addRow([]);
  const trip = String(h.tripNumber).padStart(3, "0");
  const details: Array<[string, unknown]> = [
    ["Customer", h.customer],
    ["Invoice No.", "TRIP-" + trip + "-" + orderId],
    ["Date", h.closedAt],
    ["Container", h.container],
    ["Loading Order", orderId],
    ["Trip", "#" + trip],
    ["Status", "FINANCIALLY FINALIZED"],
  ];
  for (const [label, value] of details) {
    const row = ws.addRow(Array(count).fill(""));
    row.getCell(count - 1).value = label;
    row.getCell(count).value = safe(value);
    row.getCell(count - 1).font = { bold: true, size: 10 };
    row.getCell(count).font = { size: 10 };
  }
  ws.addRow([]);
}

function addTableHeader(ws: ExcelJS.Worksheet, includeCosts: boolean) {
  const base = ["#", "Article Code", "Product", "Category", "Qty", "Wt/Bale", "Total Wt"];
  const header = ws.addRow(includeCosts ? [...base, "Price/Bale", "Total"] : base);
  header.height = 25;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: WHITE }, size: 10 };
    cell.fill = solid(BLUE);
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  return header;
}

type GroupedLine = ReturnType<typeof groupedLines>[number];

function addLineRow(ws: ExcelJS.Worksheet, line: GroupedLine, index: number, includeCosts: boolean) {
  const base = [
    index + 1,
    safe(line.article),
    safe(line.product),
    "",
    line.qty,
    line.qty ? line.weight / line.qty : 0,
    line.weight,
  ];
  const row = ws.addRow(includeCosts ? [...base, line.price, line.total / 100] : base);
  row.height = 20;
  row.eachCell((cell) => {
    cell.font = { size: 10 };
    cell.alignment = { vertical: "middle", wrapText: true };
    cell.border = { bottom: { style: "thin", color: { argb: "FFDDDDDD" } } };
    if (index % 2) cell.fill = solid(LIGHT);
  });
  row.getCell(5).numFmt = excelNumberFormat("count");
  row.getCell(6).numFmt = excelNumberFormat("weight");
  row.getCell(7).numFmt = excelNumberFormat("weight");
  if (!includeCosts) return;
  row.getCell(8).numFmt = excelNumberFormat("unit-price", {
    currencyCode: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
  row.getCell(9).numFmt = usdMoney();
}

function addLinesAndTotals(ws: ExcelJS.Worksheet, lines: readonly InvoiceRow[], includeCosts: boolean) {
  let totalQty = 0;
  let totalWeight = 0;
  let totalGoodsCents = 0;
  for (const [index, line] of groupedLines(lines).entries()) {
    totalQty += line.qty;
    totalWeight += line.weight;
    totalGoodsCents += line.total;
    addLineRow(ws, line, index, includeCosts);
  }
  const base: Array<string | number> = ["", "", "TOTALS", "", totalQty, "", totalWeight];
  const totalRow = ws.addRow(includeCosts ? [...base, "", totalGoodsCents / 100] : base);
  totalRow.height = 23;
  totalRow.eachCell(paintHeaderCell);
  totalRow.getCell(5).numFmt = excelNumberFormat("count");
  totalRow.getCell(7).numFmt = excelNumberFormat("weight");
  if (includeCosts) totalRow.getCell(9).numFmt = usdMoney();
}

function chargeSummaryRows(data: PostedTripInvoiceData): Array<[string, number]> {
  const charges = data.charges.map((charge): [string, number] => {
    const discount = String(charge.kind ?? "") === "DISCOUNT";
    const name = String(charge.name ?? "Charge") + (discount ? " (Discount)" : "");
    return [name, Number(charge.amount ?? 0) * (discount ? -1 : 1)];
  });
  return [
    ["Goods Subtotal", Number(data.header.goods)],
    ...charges,
    ["Grand Total / Customer Receivable (USD)", Number(data.header.total)],
  ];
}

function addChargeSummary(ws: ExcelJS.Worksheet, data: PostedTripInvoiceData, count: number) {
  ws.addRow([]);
  const rows = chargeSummaryRows(data);
  const labelCol = count - 1;
  const amountCol = count;
  const summaryHead = ws.addRow(Array(count).fill(""));
  summaryHead.getCell(labelCol).value = "Name";
  summaryHead.getCell(amountCol).value = "Amount";
  for (const col of [labelCol, amountCol]) paintHeaderCell(summaryHead.getCell(col));
  rows.forEach(([label, amount], index) => {
    const row = ws.addRow(Array(count).fill(""));
    row.getCell(labelCol).value = label;
    row.getCell(amountCol).value = amount;
    row.getCell(amountCol).numFmt = usdMoney("parentheses");
    if (index !== rows.length - 1) return;
    for (const col of [labelCol, amountCol]) paintHeaderCell(row.getCell(col));
  });
}

function finishSheet(ws: ExcelJS.Worksheet, headerRow: number, count: number) {
  ws.views = [{ state: "frozen", ySplit: headerRow }];
  ws.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: Math.max(headerRow, ws.rowCount), column: count },
  };
  ws.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };
}

/** Presentation only. All amounts and line membership come from the frozen posted trip snapshot. */
export function buildPostedTripInvoiceWorkbook(
  data: PostedTripInvoiceData,
  orderId: number,
  options: { includeCosts: boolean }
): ExcelJS.Workbook {
  const includeCosts = options.includeCosts;
  const wb = createWorkbook();
  wb.creator = "Factory Dispatch";
  wb.title = "Trip " + data.header.tripNumber + " invoice";
  const ws = wb.addWorksheet("Commercial Invoice", { views: [{ showGridLines: false }] });
  const columns = includeCosts ? [7, 17, 36, 18, 9, 12, 13, 14, 15] : [7, 17, 36, 18, 9, 12, 13];
  ws.columns = columns.map((width) => ({ width }));
  const count = columns.length;
  addTitleBlock(ws, data.header, orderId, count);
  const header = addTableHeader(ws, includeCosts);
  addLinesAndTotals(ws, data.lines, includeCosts);
  if (includeCosts) addChargeSummary(ws, data, count);
  finishSheet(ws, header.number, count);
  return wb;
}
