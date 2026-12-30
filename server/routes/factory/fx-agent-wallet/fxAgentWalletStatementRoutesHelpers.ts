// Extracted from ./fxAgentWalletStatementRoutes.ts
import { createCompanyPdf } from "../../../services/companyPdf";
import { PDF } from "@shared/reportColors";
import { pdfCompanyName, pdfBytes } from "../../../lib/pdfDocument";
import { createPdfTable } from "../../../lib/pdfTable";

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

export async function pdf(s: EurStatement, companyId: number | null): Promise<Buffer> {
  const doc = await createCompanyPdf(companyId, { size: "A4", margin: 36 });
  const bytes = pdfBytes(doc);
  doc.font("Helvetica-Bold").fontSize(18).fillColor(PDF.brand).text("EUR Account Ledger");
  doc
    .moveDown(0.3)
    .font("Helvetica")
    .fontSize(11)
    .text([pdfCompanyName(doc), s.accountName].filter(Boolean).join(" · "));
  doc
    .fontSize(9)
    .fillColor(PDF.muted)
    .text("Period: " + (s.fromDate || s.activatedOn) + " to " + s.toDate);
  doc
    .moveDown(0.6)
    .font("Helvetica-Bold")
    .fontSize(10)
    .fillColor(PDF.ink)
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
    color: PDF.ink,
    header: { fill: PDF.brandSoft, color: PDF.ink, fontSize: 7.5, height: 20 },
    rowLine: PDF.line,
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
      { color: row.deleted ? PDF.faint : undefined }
    );
  }
  table.row(["", "CLOSING TOTAL", "", money(s.totalEurIn), money(s.totalEurOut), money(s.closingEur)], {
    bold: true,
    fontSize: 8,
    color: PDF.ink,
    keepWithNext: 30,
  });
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(PDF.muted)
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
