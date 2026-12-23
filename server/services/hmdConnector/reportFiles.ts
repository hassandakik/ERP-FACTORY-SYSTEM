import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { resolve } from "node:path";
import type { ReportPage } from "hmd-system-connector/reports";

function label(key: string) {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replace(/^./, (x) => x.toUpperCase());
}
function printable(value: unknown) {
  const text = String(value ?? "");
  if (text.length > 32767 || Array.from(text).some((ch) => ch < " " && !["\n", "\r", "\t"].includes(ch)))
    throw Error("Unsupported report cell");
  return text;
}
function header(row: ExcelJS.Row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF173551" } };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle" };
  });
}
async function excel(page: ReportPage, metadata: string[][]) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Records", { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  const keys = [...new Set(page.rows.flatMap((row) => Object.keys(row.data)))];
  header(sheet.addRow(["Record ID", ...keys.map(label)]));
  for (const row of page.rows) {
    // Exact decimal strings and text remain literal cells, never formula objects.
    sheet.addRow([
      row.recordId,
      ...keys.map((k) => (typeof row.data[k] === "string" ? printable(row.data[k]) : (row.data[k] ?? null))),
    ]);
  }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: keys.length + 1 } };
  sheet.columns.forEach((column) => {
    let width = 14;
    column.eachCell?.((cell) => {
      width = Math.max(width, printable(cell.value).length + 3);
    });
    column.width = Math.min(width, 65);
  });
  const info = book.addWorksheet("Report details");
  header(info.addRow(["Field", "Value"]));
  info.addRows(metadata);
  info.getColumn(1).width = 24;
  info.getColumn(2).width = 90;
  info.getColumn(2).alignment = { wrapText: true };
  return new Uint8Array(await book.xlsx.writeBuffer());
}
async function pdf(page: ReportPage, title: string, metadata: string[][]) {
  const doc = new PDFDocument({ size: "A4", margin: 42, autoFirstPage: false });
  const parts: Buffer[] = [];
  const result = new Promise<Buffer>((done, fail) => {
    let length = 0;
    doc.on("data", (chunk: Buffer) => {
      length += chunk.length;
      if (length > 2097152) doc.destroy(Error("PDF too large"));
      else parts.push(chunk);
    });
    doc.on("error", fail);
    doc.on("end", () => done(Buffer.concat(parts)));
  });
  try {
    doc.registerFont("body", resolve("server/fonts/loading-report/DejaVuSans.ttf"));
    let number = 0;
    doc.on("pageAdded", () => {
      if (++number > 150) throw Error("Narrow report selection");
      doc.font("body").fontSize(14).fillColor("#173551").text(title, 42, 34, { width: 475, lineBreak: false });
      doc.fontSize(9).text(String(number), 515, 40, { width: 35, align: "right", lineBreak: false });
      doc.moveTo(42, 63).lineTo(550, 63).strokeColor("#198379").stroke();
      doc.x = 42;
      doc.y = 76;
    });
    doc.addPage();
    function field(k: string, v: unknown) {
      const value = printable(v);
      if (doc.y > 755) doc.addPage();
      const start = doc.y;
      doc.fontSize(9).fillColor("#486479").text(label(k), 42, start, { width: 155 });
      const end = doc.y;
      doc.fillColor("#122E44").text(value, 205, start, { width: 345, lineGap: 1 });
      doc.y = Math.max(doc.y, end) + 5;
    }
    for (const [key, value] of metadata) field(key, value);
    for (const row of page.rows) {
      if (doc.y > 720) doc.addPage();
      doc
        .moveDown(0.5)
        .fontSize(11)
        .fillColor("#08786F")
        .text("Record " + row.recordId, 42, doc.y, { width: 505 })
        .moveDown(0.4);
      for (const [key, value] of Object.entries(row.data)) field(key, value);
    }
    doc.end();
  } catch (error) {
    doc.destroy();
    throw error;
  }
  return result;
}
export async function renderRows(name: string, format: "pdf" | "xlsx", page: ReportPage, filters: unknown) {
  const title = label(name.replace(/^hmd_report_/, ""));
  const metadata = [
    ["Report", title],
    ["Company ID", String(page.companyId)],
    ["Generated", page.generatedAt],
    ["Records", String(page.rows.length)],
    ["More available", page.hasMore ? "Yes" : "No"],
    ["Filters", printable(JSON.stringify(filters))],
  ];
  return format === "xlsx" ? excel(page, metadata) : pdf(page, title, metadata);
}
