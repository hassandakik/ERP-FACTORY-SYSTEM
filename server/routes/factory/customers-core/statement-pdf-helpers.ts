// Extracted from ./statement-pdf.ts
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { writeStatementCustomerLegalName } from "./writeStatementCustomerLegalName";
import { statementPdfStep } from "./statementPdfStep";
import { createPdfTable, type PdfTable } from "../../../lib/pdfTable";
import { statementPeriod } from "../../../services/factory/customers-core/statement-pdf-helpers";

export function registerFactoryCustomerStatementPdfRoutes(app: Express) {
  // ── Customer Statement: PDF Export ──────────────────────────────────────
  app.get("/api/factory/customers/:id/statement/export-pdf", requireAuth, async (req: Request, res: Response) => {
    try {
      const statementPdf = await statementPdfStep({ req, res });
      if (statementPdf.done) return statementPdf.value;
      const {
        doc,
        custHasArabicFont,
        logoBuffer,
        company,
        customer,
        dateFromParam,
        dateToParam,
        destFilterParam,
        fmtDate,
      } = statementPdf;
      const PAGE_W = doc.page.width; // 595
      const MARGIN = 40;
      const CONTENT_W = PAGE_W - MARGIN * 2; // 515

      let y = MARGIN;

      // ── Logo — centered, max 180 × 80, aspect-ratio preserved ──
      const LOGO_MAX_W = 180;
      const LOGO_MAX_H = 80;
      if (logoBuffer) {
        try {
          doc.image(logoBuffer, (PAGE_W - LOGO_MAX_W) / 2, 12, { fit: [LOGO_MAX_W, LOGO_MAX_H] });
          y = 12 + LOGO_MAX_H + 6;
        } catch {
          y = 40;
        }
      }

      // ── Company name below logo ──
      const resolveCompanyName = () => company?.name || "";
      doc
        .fillColor("#000000")
        .font("Helvetica-Bold")
        .fontSize(10)
        .text(resolveCompanyName(), MARGIN, y, { width: CONTENT_W, align: "center", lineBreak: false });
      y += 15;
      // ── "Account Statement" banner ──
      doc.rect(MARGIN, y, CONTENT_W, 30).fill("#1F3864");
      doc
        .fillColor("#FFFFFF")
        .font("Helvetica-Bold")
        .fontSize(13)
        .text("Account Statement", MARGIN, y + 8, { width: CONTENT_W, align: "center", lineBreak: false });
      y += 34;

      // ── Customer info line ──
      writeStatementCustomerLegalName({ customer, custHasArabicFont, doc, x: MARGIN, y, width: CONTENT_W });
      y += 14;
      // ── Period / filter info ──
      const matchesParamDestFilter = () => dateFromParam || dateToParam || destFilterParam;
      if (matchesParamDestFilter()) {
        const periodParts = statementPeriod(dateFromParam, dateToParam, fmtDate);
        if (destFilterParam) periodParts.push(`Destination: ${destFilterParam.toUpperCase()}`);
        doc
          .fillColor("#555555")
          .font("Helvetica")
          .fontSize(8)
          .text(periodParts.join("   |   "), MARGIN, y, { width: CONTENT_W, align: "center", lineBreak: false });
        y += 12;
      }
      y += 4;
      doc.y = y;
      const table = startStatementTable(doc);
      drawStatementRows(table, statementPdf);
      drawStatementTotals(table, statementPdf);

      doc.end();
    } catch (error: unknown) {
      logger.error("Error exporting customer statement PDF:", { error });
      sendHttpError(res, error);
    }
  });
}

type StatementPdf = Extract<Awaited<ReturnType<typeof statementPdfStep>>, { done: false }>;

/** The amount in the debit or the credit column. */
const onSide = (amount: string, isDebit: boolean) => (isDebit ? [amount, ""] : ["", amount]);

function startStatementTable(doc: PDFKit.PDFDocument): PdfTable {
  return createPdfTable(doc, {
    columns: [
      { header: "Date", width: 75 },
      { header: "Type", width: 70 },
      { header: "Container", width: 100 },
      { header: "Particulars", width: 95 },
      { header: "Debit (Dr)", width: 88, align: "right" },
      { header: "Credit (Cr)", width: 87, align: "right" },
    ],
    bottom: doc.page.height - 55,
    fontSize: 7.5,
    rowHeight: 20,
    paddingX: 3,
    header: { fill: "#1F3864", color: "#FFFFFF", height: 16 },
    stripe: "#F7F8FC",
    rowLine: "#DADADA",
  });
}

function drawStatementRows(
  table: PdfTable,
  { dateFromParam, bfRunning, rows, fmtAmt, fmtDate, txLabel }: StatementPdf
) {
  // Balance B/F: only for a start date, when there is an earlier balance.
  if (dateFromParam && Math.abs(bfRunning) > 0.005) {
    table.row(["", "", "", "Balance B/F", ...onSide(fmtAmt(Math.abs(bfRunning)), bfRunning >= 0)], {
      fill: "#EFF3FB",
      bold: true,
    });
  }
  for (const row of rows) {
    table.row(
      [
        fmtDate(row.transactionDate),
        txLabel(row.transactionType),
        row.container || "",
        row.particulars || "",
        fmtAmt(row.debit),
        fmtAmt(row.credit),
      ],
      { keepWithNext: row.rowNote ? 12 : 0 }
    );
    if (row.rowNote) {
      table.row(["", "", { text: row.rowNote, span: 4 }], {
        fill: "#FFFFFF",
        color: "#666666",
        fontSize: 6.5,
        height: 12,
      });
    }
  }
}

function drawStatementTotals(
  table: PdfTable,
  { customer, totalDr, totalCr, closingBalance, closingBalanceSide, fmtAmt, fmtBalance }: StatementPdf
) {
  const totals = { bold: true, height: 16 };
  table.row(["", "", "TOTAL", "", fmtAmt(totalDr) || "$0", fmtAmt(totalCr) || "$0"], {
    ...totals,
    fill: "#1F3864",
    color: "#FFFFFF",
    gap: 10,
    line: "#888888",
    keepWithNext: 18,
  });
  const closing = fmtBalance(closingBalance, closingBalanceSide);
  table.row(["", "", "Closing Balance", "", ...onSide(closing, closingBalanceSide === "Dr")], {
    ...totals,
    fill: "#EFF3FB",
    gap: 2,
  });
  if (customer.statementNote) {
    table.row(
      [
        { text: "Note:", bold: true },
        { text: customer.statementNote, span: 5 },
      ],
      {
        fill: "#F4F6FB",
        color: "#333333",
        gap: 4,
      }
    );
  }
}
