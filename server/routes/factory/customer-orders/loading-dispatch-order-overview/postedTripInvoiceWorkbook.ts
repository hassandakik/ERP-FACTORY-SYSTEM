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
const blue = "FF1F3864",
  light = "FFF5F5F5",
  white = "FFFFFFFF";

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

type GroupedLine = ReturnType<typeof groupedLines>[number];
function lineValues(index: number, line: GroupedLine, includeCosts: boolean) {
  return includeCosts
    ? [
        index + 1,
        safe(line.article),
        safe(line.product),
        "",
        line.qty,
        line.qty ? line.weight / line.qty : 0,
        line.weight,
        line.price,
        line.total / 100,
      ]
    : [
        index + 1,
        safe(line.article),
        safe(line.product),
        "",
        line.qty,
        line.qty ? line.weight / line.qty : 0,
        line.weight,
      ];
}

function addCostSummary(ws: ExcelJS.Worksheet, h: InvoiceRow, charges: readonly InvoiceRow[], count: number) {
  ws.addRow([]);
  const chargeRows = charges.map((charge) => ({
    name: String(charge.name ?? "Charge"),
    kind: String(charge.kind ?? ""),
    amount: Number(charge.amount ?? 0),
  }));
  const rows: Array<[string, number]> = [
    ["Goods Subtotal", Number(h.goods)],
    ...chargeRows.map(
      (charge) =>
        [
          charge.name + (charge.kind === "DISCOUNT" ? " (Discount)" : ""),
          charge.amount * (charge.kind === "DISCOUNT" ? -1 : 1),
        ] as [string, number]
    ),
    ["Grand Total / Customer Receivable (USD)", Number(h.total)],
  ];
  const labelCol = count - 1,
    amountCol = count;
  const summaryHead = ws.addRow(Array(count).fill(""));
  summaryHead.getCell(labelCol).value = "Name";
  summaryHead.getCell(amountCol).value = "Amount";
  for (const col of [labelCol, amountCol]) {
    summaryHead.getCell(col).font = { bold: true, color: { argb: white } };
    summaryHead.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: blue } };
  }
  rows.forEach(([label, amount], index) => {
    const row = ws.addRow(Array(count).fill(""));
    row.getCell(labelCol).value = label;
    row.getCell(amountCol).value = amount;
    row.getCell(amountCol).numFmt = excelNumberFormat("money", { currencyCode: "USD", negativeStyle: "parentheses" });
    if (index === rows.length - 1) {
      for (const col of [labelCol, amountCol]) {
        row.getCell(col).font = { bold: true, color: { argb: white } };
        row.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: blue } };
      }
    }
  });
}

/** Presentation only. All amounts and line membership come from the frozen posted trip snapshot. */
export function buildPostedTripInvoiceWorkbook(
  data: PostedTripInvoiceData,
  orderId: number,
  options: { includeCosts: boolean }
): ExcelJS.Workbook {
  const h = data.header;
  const includeCosts = options.includeCosts;
  const wb = createWorkbook();
  wb.creator = "Factory Dispatch";
  wb.title = "Trip " + h.tripNumber + " invoice";
  const ws = wb.addWorksheet("Commercial Invoice", { views: [{ showGridLines: false }] });
  const columns = includeCosts ? [7, 17, 36, 18, 9, 12, 13, 14, 15] : [7, 17, 36, 18, 9, 12, 13];
  ws.columns = columns.map((width) => ({ width }));
  const count = columns.length;
  const addTitle = (text: string, rowHeight: number, size: number) => {
    const row = ws.addRow([text]);
    ws.mergeCells(row.number, 1, row.number, count);
    row.height = rowHeight;
    row.getCell(1).font = { bold: true, size, color: { argb: blue } };
    row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  };
  ws.addRow([]);
  addTitle(String(h.company || "DAKZO SYSTEMS"), 26, 16);
  addTitle("Commercial Invoice — Financially Finalized Trip", 23, 14);
  ws.addRow([]);
  const details: Array<[string, unknown]> = [
    ["Customer", h.customer],
    ["Invoice No.", "TRIP-" + String(h.tripNumber).padStart(3, "0") + "-" + orderId],
    ["Date", h.closedAt],
    ["Container", h.container],
    ["Loading Order", orderId],
    ["Trip", "#" + String(h.tripNumber).padStart(3, "0")],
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
  const headers = includeCosts
    ? ["#", "Article Code", "Product", "Category", "Qty", "Wt/Bale", "Total Wt", "Price/Bale", "Total"]
    : ["#", "Article Code", "Product", "Category", "Qty", "Wt/Bale", "Total Wt"];
  const header = ws.addRow(headers);
  header.height = 25;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: white }, size: 10 };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: blue } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  let totalQty = 0,
    totalWeight = 0,
    totalGoodsCents = 0;
  for (const [index, line] of groupedLines(data.lines).entries()) {
    totalQty += line.qty;
    totalWeight += line.weight;
    totalGoodsCents += line.total;
    const row = ws.addRow(lineValues(index, line, includeCosts));
    row.height = 20;
    row.eachCell((cell) => {
      cell.font = { size: 10 };
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.border = { bottom: { style: "thin", color: { argb: "FFDDDDDD" } } };
      if (index % 2) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: light } };
    });
    row.getCell(5).numFmt = excelNumberFormat("count");
    row.getCell(6).numFmt = excelNumberFormat("weight");
    row.getCell(7).numFmt = excelNumberFormat("weight");
    if (includeCosts) {
      row.getCell(8).numFmt = excelNumberFormat("unit-price", {
        currencyCode: "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      });
      row.getCell(9).numFmt = excelNumberFormat("money", { currencyCode: "USD" });
    }
  }
  const totalValues: Array<string | number> = includeCosts
    ? ["", "", "TOTALS", "", totalQty, "", totalWeight, "", totalGoodsCents / 100]
    : ["", "", "TOTALS", "", totalQty, "", totalWeight];
  const totalRow = ws.addRow(totalValues);
  totalRow.height = 23;
  totalRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: blue } };
  });
  totalRow.getCell(5).numFmt = excelNumberFormat("count");
  totalRow.getCell(7).numFmt = excelNumberFormat("weight");
  if (includeCosts) totalRow.getCell(9).numFmt = excelNumberFormat("money", { currencyCode: "USD" });

  if (includeCosts) addCostSummary(ws, data.header, data.charges, count);
  ws.views = [{ state: "frozen", ySplit: header.number }];
  ws.autoFilter = {
    from: { row: header.number, column: 1 },
    to: { row: Math.max(header.number, ws.rowCount), column: count },
  };
  ws.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };
  return wb;
}
