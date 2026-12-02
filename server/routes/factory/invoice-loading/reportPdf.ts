import { existsSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";

import { sumMoney, toMoney } from "../../../lib/money";
import type { LoadingSummary, SessionLoadingReportInput } from "./reportHtml";

const navy = "#1e3a5f";
const arabicFont = path.join(process.cwd(), "server", "fonts", "Amiri-Regular.ttf");
const hasArabicFont = existsSync(arabicFont);

type ReportRow = (number | string)[];
type Bale = SessionLoadingReportInput["remainingBales"][number];

function dateTime(value?: Date | string | null, fallback = "—"): string {
  return value ? new Date(value).toLocaleString() : fallback;
}

function renderPdf(title: string, write: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36, info: { Title: title } });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fillColor(navy).font("Helvetica-Bold").fontSize(18).text(title);
    doc.fillColor("#475569").font("Helvetica").fontSize(9).text(`Generated ${new Date().toLocaleString()}`);
    doc.moveDown();
    write(doc);
    doc.end();
  });
}

function writeTable(
  doc: PDFKit.PDFDocument,
  title: string,
  headings: string[],
  rows: ReportRow[],
  numericColumns: number[] = []
) {
  doc.moveDown(0.5);
  if (doc.y + 46 > doc.page.height - doc.page.margins.bottom) doc.addPage();
  doc.fillColor(navy).font("Helvetica-Bold").fontSize(11).text(title);
  doc.moveDown(0.25).font("Helvetica").fontSize(9);

  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const table = doc.table({
    maxWidth: width,
    defaultStyle: { padding: 4, border: 0.5, borderColor: "#dbe3ed", textColor: "#111827" },
    columnStyles: (column) => (numericColumns.includes(column) ? { align: { x: "right" } } : undefined),
    rowStyles: (row) => ({ backgroundColor: row === 0 ? "#dbeafe" : row % 2 ? "#ffffff" : "#f8fafc" }),
  });
  table.row(headings.map((text) => ({ text, type: "TH", font: { src: "Helvetica-Bold" } })));
  for (const row of rows) {
    table.row(
      row.map((value) => {
        const text = String(value);
        return hasArabicFont && /\p{Script=Arabic}/u.test(text) ? { text, font: { src: arabicFont } } : text;
      })
    );
  }
  table.end();
}

function baleRow(bale: Bale, index: number): ReportRow {
  return [
    index + 1,
    bale.baleReference,
    bale.articleCode || "",
    bale.productName || "",
    toMoney(bale.weightKg).toFixed(3),
  ];
}

const baleHeadings = ["#", "Bale Reference", "Article Code", "Product Name", "Weight (kg)"];

function writeRemainingBales(doc: PDFKit.PDFDocument, bales: Bale[], finished: string) {
  const title = `REMAINING BALES TO LOAD (${bales.length})`;
  if (bales.length === 0) {
    doc.moveDown().fillColor(navy).font("Helvetica-Bold").fontSize(11).text(title);
    doc.fillColor("#065f46").font("Helvetica").fontSize(9).text(finished);
    return;
  }
  writeTable(
    doc,
    title,
    baleHeadings,
    [
      ...bales.map(baleRow),
      [
        "",
        "Total remaining",
        "",
        "",
        `${sumMoney(bales.map((b) => b.weightKg)).toFixed(3)} kg · ${bales.length} bales`,
      ],
    ],
    [0, 4]
  );
}

export function renderInvoiceLoadingReportPdf(summary: LoadingSummary): Promise<Buffer> {
  const { invoice, totals, lines, sessions, invoiceBales } = summary;
  const loaded = invoiceBales.filter((bale) => bale.loaded);
  const remaining = invoiceBales.filter((bale) => !bale.loaded);

  return renderPdf("INVOICE LOADING REPORT", (doc) => {
    writeTable(
      doc,
      "Invoice details",
      ["Invoice", "Customer", "Date", "Status", "Invoice Bales", "Loaded", "Remaining"],
      [
        [
          invoice.invoiceNumber || `#${invoice.id}`,
          invoice.customerName || "—",
          invoice.orderDate || "—",
          invoice.status || "—",
          totals.invoiceBales,
          totals.alreadyLoaded,
          totals.remaining,
        ],
      ],
      [4, 5, 6]
    );
    writeTable(
      doc,
      "SUMMARY BY ARTICLE",
      ["Article Code", "Product Name", "Invoice Qty", "Loaded", "Remaining", "Progress"],
      lines.map((line) => [
        line.articleCode,
        line.productName || "",
        line.invoiceQty,
        line.alreadyLoaded,
        line.remaining,
        `${line.invoiceQty > 0 ? Math.round((line.alreadyLoaded / line.invoiceQty) * 100) : 0}%`,
      ]),
      [2, 3, 4, 5]
    );
    writeTable(
      doc,
      `LOADING SESSIONS (${sessions.length})`,
      ["#", "Status", "Truck", "Driver", "Started", "Completed", "Bales"],
      sessions.map((session, index) => [
        index + 1,
        session.status,
        session.truckNo || "—",
        session.driverName || "—",
        dateTime(session.startedAt, ""),
        dateTime(session.completedAt),
        session.totalBales,
      ]),
      [0, 6]
    );
    writeTable(
      doc,
      `LOADED BALES (${loaded.length})`,
      [...baleHeadings, "Session"],
      [
        ...loaded.map((bale, index) => [
          ...baleRow(bale, index),
          bale.loadedSessionId ? `#${bale.loadedSessionId}` : "",
        ]),
        ["", "Total loaded", "", "", sumMoney(loaded.map((b) => b.weightKg)).toFixed(3), `${loaded.length} bales`],
      ],
      [0, 4, 5]
    );
    writeRemainingBales(doc, remaining, "All bales have been loaded.");
  });
}

export function renderSessionLoadingReportPdf({
  session,
  invoice,
  sessionBales,
  remainingBales,
}: SessionLoadingReportInput): Promise<Buffer> {
  return renderPdf(`LOADING SESSION #${session.id}`, (doc) => {
    writeTable(
      doc,
      "Session details",
      ["Field", "Value"],
      [
        ["Invoice", invoice?.invoiceNumber || `#${session.invoiceId}`],
        ["Customer", invoice?.customerName || "—"],
        ["Truck No", session.truckNo || "—"],
        ["Driver", session.driverName || "—"],
        ["Status", session.status],
        ["Started", dateTime(session.startedAt)],
        ["Completed", dateTime(session.completedAt)],
        ["Notes", session.notes || "—"],
        ["Scanned This Session", sessionBales.length],
        ["Remaining Overall", remainingBales.length],
      ]
    );
    writeTable(
      doc,
      `SCANNED BALES (${sessionBales.length})`,
      [...baleHeadings, "Scanned At"],
      [
        ...sessionBales.map((bale, index) => [...baleRow(bale, index), dateTime(bale.scannedAt, "")]),
        ["", "Total", "", "", sumMoney(sessionBales.map((b) => b.weightKg)).toFixed(3), `${sessionBales.length} bales`],
      ],
      [0, 4]
    );
    writeRemainingBales(doc, remainingBales, "All bales for this invoice have been loaded.");
  });
}
