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

function appendTripInvoiceArticles(ws: ExcelJS.Worksheet, lines: readonly InvoiceRow[]): void {
  const groups = new Map<
    string,
    { article: string; product: string; basis: string; price: number; qty: number; weight: number; total: number }
  >();
  for (const l of lines) {
    const key = JSON.stringify([l.articleCode, l.productName, l.pricingMode, l.unitPrice]);
    const g = groups.get(key) || {
      article: String(l.articleCode),
      product: String(l.productName),
      basis: String(l.pricingMode),
      price: Number(l.unitPrice),
      qty: 0,
      weight: 0,
      total: 0,
    };
    g.qty++;
    g.weight += Number(l.weightKg);
    g.total += cents(l.lineTotal);
    groups.set(key, g);
  }
  for (const g of groups.values())
    ws.addRow([safe(g.article), safe(g.product), g.qty, g.weight, g.basis, g.price, g.total / 100]);
}

function formatTripInvoiceColumns(ws: ExcelJS.Worksheet): void {
  ws.getColumn(6).numFmt = excelNumberFormat("unit-price", {
    currencyCode: "USD",
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
  ws.getColumn(7).numFmt = excelNumberFormat("money", { currencyCode: "USD", negativeStyle: "parentheses" }).replace(
    ";(",
    ";[Red]("
  );
  ws.getColumn(4).numFmt = excelNumberFormat("weight");
  ws.getColumn(3).numFmt = excelNumberFormat("count");
}

/** Presentation only: route validates frozen posted totals and company access before calling. */
export function buildPostedTripInvoiceWorkbook(data: PostedTripInvoiceData, orderId: number): ExcelJS.Workbook {
  const h = data.header;
  const wb = createWorkbook();
  wb.creator = "Factory Dispatch";
  wb.title = "Trip " + h.tripNumber + " invoice";
  const ws = wb.addWorksheet("Trip Invoice", { views: [{ state: "frozen", ySplit: 9 }] });
  ws.columns = [
    { width: 19 },
    { width: 37 },
    { width: 12 },
    { width: 16 },
    { width: 17 },
    { width: 17 },
    { width: 19 },
  ];
  ws.mergeCells("A1:G2");
  ws.getCell("A1").value = safe(h.company || "FACTORY");
  ws.getCell("A1").font = { size: 19, bold: true, color: { argb: "FFFFFFFF" } };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF173F76" } };
  ws.getCell("A1").alignment = { vertical: "middle" };
  ws.mergeCells("A3:G3");
  ws.getCell("A3").value = "CUSTOMER TRIP INVOICE — POSTED FINANCIAL RECORD";
  ws.getCell("A3").font = { bold: true, size: 14, color: { argb: "FF173F76" } };
  ws.getCell("A5").value = "Customer";
  ws.getCell("B5").value = safe(h.customer);
  ws.getCell("D5").value = "Trip #";
  ws.getCell("E5").value = Number(h.tripNumber);
  ws.getCell("A6").value = "Order #";
  ws.getCell("B6").value = orderId;
  ws.getCell("D6").value = "Container";
  ws.getCell("E6").value = safe(h.container);
  ws.getCell("A7").value = "Closed at";
  ws.getCell("B7").value = h.closedAt ? String(h.closedAt) : "—";
  ws.getRow(8).values = [
    "Article code",
    "Product description",
    "Bales",
    "Weight KG",
    "Price basis",
    "Unit price USD",
    "Line total USD",
  ];
  const headerRow = ws.getRow(8);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF173F76" } };
  appendTripInvoiceArticles(ws, data.lines);
  ws.addRow([]);
  ws.addRow(["", "GOODS SUBTOTAL", "", "", "", "", Number(h.goods)]);
  ws.addRow(["", "ADDITIONAL CHARGES / DISCOUNTS"]);
  for (const c of data.charges)
    ws.addRow(["", safe(c.name), c.kind, "", "", "", Number(c.amount) * (c.kind === "DISCOUNT" ? -1 : 1)]);
  ws.addRow(["", "BILLABLE CHARGES", "", "", "", "", Number(h.billable)]);
  ws.addRow(["", "DISCOUNTS", "", "", "", "", -Number(h.discounts)]);
  const totalRow = ws.addRow(["", "TOTAL CUSTOMER RECEIVABLE (USD)", "", "", "", "", Number(h.total)]);
  totalRow.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  totalRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF173F76" } };
  formatTripInvoiceColumns(ws);
  ws.pageSetup = { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return wb;
}
