// Extracted from ./fxAgentWalletStatementRoutes.ts
import { pdfBytes } from "../../../lib/pdfDocument";
import { createPdfTable } from "../../../lib/pdfTable";
import PDFDocument from "pdfkit";

export type EurRow = {
  id: number;
  date: string;
  kind: string;
  description: string;
  detail: string;
  eurIn: string;
  eurOut: string;
  balance: string;
  rateUsdPerEur: string;
  voucherId: number | null;
  deleted?: boolean;
};

export type EurStatement = {
  accountName: string;
  activatedOn: string;
  fromDate: string | null;
  toDate: string;
  openingEur: string;
  totalEurIn: string;
  totalEurOut: string;
  closingEur: string;
  rows: EurRow[];
};

export const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export const money = (v: string) =>
  Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });

export async function pdf(s: EurStatement): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 36 });
  const bytes = pdfBytes(doc);
  doc.font("Helvetica-Bold").fontSize(18).fillColor("#1e293b").text("EUR Account Ledger");
  doc.moveDown(0.3).font("Helvetica").fontSize(11).text(s.accountName);
  doc
    .fontSize(9)
    .fillColor("#64748b")
    .text("Period: " + (s.fromDate || s.activatedOn) + " to " + s.toDate);
  doc
    .moveDown(0.6)
    .font("Helvetica-Bold")
    .fontSize(10)
    .fillColor("#0f172a")
    .text("Opening: EUR " + money(s.openingEur) + "    Closing: EUR " + money(s.closingEur));
  doc.moveDown();
  doc.y += 5;
  const table = createPdfTable(doc, {
    columns: [
      { header: "DATE", width: 57 },
      { header: "PARTICULARS", width: 171 },
      { header: "NOTES", width: 119 },
      { header: "DEBIT", width: 58, align: "right" },
      { header: "CREDIT", width: 58, align: "right" },
      { header: "BALANCE", width: 60, align: "right" },
    ],
    fontSize: 7.8,
    rowHeight: 22,
    paddingY: 5,
    color: "#1e293b",
    header: { fill: "#e9eef5", color: "#334155", fontSize: 7.5, height: 20 },
    rowLine: "#e2e8f0",
  });
  table.row([s.fromDate || s.activatedOn, "Opening Balance", "", "", "", money(s.openingEur)]);
  for (const row of s.rows) {
    table.row(
      [
        row.date,
        row.description,
        rowNotes(row),
        row.eurIn === "0.000000" ? "" : money(row.eurIn),
        row.eurOut === "0.000000" ? "" : money(row.eurOut),
        row.deleted ? "—" : money(row.balance),
      ],
      { color: row.deleted ? "#94a3b8" : undefined }
    );
  }
  table.row(["", "CLOSING TOTAL", "", money(s.totalEurIn), money(s.totalEurOut), money(s.closingEur)], {
    bold: true,
    fontSize: 8,
    color: "#0f172a",
    keepWithNext: 30,
  });
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor("#64748b")
    .text(
      "All amounts in EUR. Deleted payments (if shown) are excluded from balances. Historical USD vouchers are separate.",
      36,
      doc.y + 4,
      { width: 523 }
    );
  doc.end();
  return bytes;
}

function rowNotes(row: EurRow): string {
  return [
    row.detail,
    row.rateUsdPerEur ? "USD/EUR " + row.rateUsdPerEur : "",
    row.voucherId ? "Voucher #" + row.voucherId : "",
    row.deleted ? "DELETED — excluded from balance" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
