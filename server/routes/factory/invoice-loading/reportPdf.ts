import { PDF } from "@shared/reportColors";
import { createDesignedPdf, pdfBytes, pdfCompanyName, type PdfDesign } from "../../../lib/pdfDocument";

import { sumMoney, toMoney } from "../../../lib/money";
import type { LoadingSummary, SessionLoadingReportInput } from "./reportHtml";
import { registerLoadingReportFonts, writeReportTable } from "./reportPdfTable";

const navy = PDF.brand;

type ReportRow = (number | string)[];
type Bale = SessionLoadingReportInput["remainingBales"][number];

function dateTime(value?: Date | string | null, fallback = "—"): string {
  return value ? new Date(value).toLocaleString() : fallback;
}

/** Draws only: the caller reads the company's design, so this needs no database. */
async function renderPdf(
  title: string,
  design: PdfDesign | undefined,
  write: (doc: PDFKit.PDFDocument) => void
): Promise<Buffer> {
  const doc = createDesignedPdf(design, { margin: 36, info: { Title: title } });
  const bytes = pdfBytes(doc);

  registerLoadingReportFonts(doc);
  doc.fillColor(navy).font("DejaVuSans-Bold").fontSize(18).text(title);
  doc
    .fillColor(PDF.muted)
    .font("DejaVuSans")
    .fontSize(9)
    .text([pdfCompanyName(doc), `Generated ${new Date().toLocaleString()}`].filter(Boolean).join(" · "));
  doc.moveDown();
  write(doc);
  doc.end();
  return bytes;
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
    doc.moveDown().fillColor(navy).font("DejaVuSans-Bold").fontSize(11).text(title);
    doc.fillColor(PDF.success).font("DejaVuSans").fontSize(9).text(finished);
    return;
  }
  writeReportTable(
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

export function renderInvoiceLoadingReportPdf(summary: LoadingSummary, design?: PdfDesign): Promise<Buffer> {
  const { invoice, totals, lines, sessions, invoiceBales } = summary;
  const loaded = invoiceBales.filter((bale) => bale.loaded);
  const remaining = invoiceBales.filter((bale) => !bale.loaded);

  return renderPdf("INVOICE LOADING REPORT", design, (doc) => {
    writeReportTable(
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
    writeReportTable(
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
    writeReportTable(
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
    writeReportTable(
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

export function renderSessionLoadingReportPdf(
  { session, invoice, sessionBales, remainingBales }: SessionLoadingReportInput,
  design?: PdfDesign
): Promise<Buffer> {
  return renderPdf(`LOADING SESSION #${session.id}`, design, (doc) => {
    writeReportTable(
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
    writeReportTable(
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
