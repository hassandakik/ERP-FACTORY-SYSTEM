// Extracted from ./statement-pdf.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { writeStatementCustomerLegalName } from "./writeStatementCustomerLegalName";
import { startCustomerStatementPdf } from "./startCustomerStatementPdf";
import { createStatementCellHelpers } from "./createStatementCellHelpers";

export function registerFactoryCustomerStatementPdfRoutes(app: Express) {
  // ── Customer Statement: PDF Export ──────────────────────────────────────
  app.get("/api/factory/customers/:id/statement/export-pdf", requireAuth, async (req: Request, res: Response) => {
    try {
      const statementPdf = await startCustomerStatementPdf(req, res);
      if (statementPdf.done) return statementPdf.value;
      const {
        doc,
        custHasArabicFont,
        custHasAr,
        logoBuffer,
        company,
        customer,
        dateFromParam,
        dateToParam,
        destFilterParam,
        fmtDate,
        bfRunning,
        fmtAmt,
        rows,
        txLabel,
        totalDr,
        totalCr,
        fmtBalance,
        closingBalance,
        closingBalanceSide,
        custShape,
        PAGE_W,
        MARGIN,
        CONTENT_W,
        SAFE_BOT,
        colX,
        colW,
        colHdr,
        colAlignArr,
        CP,
        ROW_PAD,
      } = statementPdf;
      const MIN_ROW = 14; // minimum row height
      const HDR_H = 16; // table column-header height
      const FS = 7.5; // body font size

      let y = MARGIN;

      const statementCellHelpers = createStatementCellHelpers({ custHasArabicFont, custHasAr, doc, custShape }, FS);
      const { cellRender, cellH } = statementCellHelpers;

      // ── Helper: draw table column header (updates y) ──
      const drawTableHdr = () => {
        doc.rect(MARGIN, y, CONTENT_W, HDR_H).fill("#1F3864");
        doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(FS);
        colHdr.forEach((h, i) => {
          doc.text(h, colX[i] + CP, y + 4, { width: colW[i] - CP * 2, align: colAlignArr[i], lineBreak: false });
        });
        doc.fillColor("#000000").font("Helvetica").fontSize(FS);
        y += HDR_H;
      };

      // ── Helper: ensure vertical space; add page + redraw header if needed ──
      const ensureSpace = (needed: number) => {
        if (y + needed > SAFE_BOT) {
          doc.addPage();
          y = MARGIN;
          drawTableHdr();
        }
      };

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
      doc.fillColor("#000000").font("Helvetica").fontSize(9).text("Customer:  ", MARGIN, y, { continued: true });
      writeStatementCustomerLegalName({ customer, custHasArabicFont, custHasAr, doc, custShape });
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
      // ── Table header ──
      drawTableHdr();
      // ── Balance B/F row (only when date-filtered and there's a prior balance) ──
      const matchesParamAbsBfRunning = () => dateFromParam && Math.abs(bfRunning) > 0.005;
      if (matchesParamAbsBfRunning()) {
        const bfAbs = Math.abs(bfRunning);
        const resolveBfSide = () => bfRunning >= 0 ? "Dr" : "Cr";
        const bfSide = resolveBfSide();
        const bfRowH = MIN_ROW + ROW_PAD * 2;
        ensureSpace(bfRowH);
        doc.rect(MARGIN, y, CONTENT_W, bfRowH - 1).fill("#EFF3FB");
        doc.fillColor("#000000").font("Helvetica-Bold").fontSize(FS);
        doc.text("Balance B/F", colX[3] + CP, y + ROW_PAD, { width: colW[3] - CP * 2, lineBreak: false });
        if (bfSide === "Dr") {
          doc.text(fmtAmt(bfAbs), colX[4] + CP, y + ROW_PAD, {
            width: colW[4] - CP * 2,
            align: "right",
            lineBreak: false,
          });
        } else {
          doc.text(fmtAmt(bfAbs), colX[5] + CP, y + ROW_PAD, {
            width: colW[5] - CP * 2,
            align: "right",
            lineBreak: false,
          });
        }
        doc.fillColor("#000000").font("Helvetica").fontSize(FS);
        y += bfRowH;
      }

      // ── Data rows ──
      rows.forEach((row, idx: number) => {
        const cTxt = row.container || "";
        const pTxt = row.particulars || "";

        // Calculate row height from the two wrapping columns
        const rowH = Math.max(MIN_ROW, cellH(cTxt, colW[2] - CP * 2), cellH(pTxt, colW[3] - CP * 2)) + ROW_PAD * 2;

        ensureSpace(rowH);

        // Alternating row background
        if (idx % 2 === 1) {
          doc.rect(MARGIN, y, CONTENT_W, rowH).fill("#F7F8FC");
          doc.fillColor("#000000");
        }

        // Bottom separator
        doc
          .moveTo(MARGIN, y + rowH - 0.5)
          .lineTo(MARGIN + CONTENT_W, y + rowH - 0.5)
          .lineWidth(0.2)
          .strokeColor("#DADADA")
          .stroke();

        doc.font("Helvetica").fontSize(FS).fillColor("#000000");

        // Date
        doc.text(fmtDate(row.transactionDate), colX[0] + CP, y + ROW_PAD, {
          width: colW[0] - CP * 2,
          lineBreak: false,
        });
        // Type
        doc.text(txLabel(row.transactionType), colX[1] + CP, y + ROW_PAD, {
          width: colW[1] - CP * 2,
          lineBreak: false,
        });
        // Container — only for INVOICE rows
        cellRender(cTxt, colX[2] + CP, y + ROW_PAD, colW[2] - CP * 2);
        // Particulars — destination (INVOICE) or narration (others)
        cellRender(pTxt, colX[3] + CP, y + ROW_PAD, colW[3] - CP * 2);
        // Reset font after possible Arabic
        doc.font("Helvetica").fontSize(FS).fillColor("#000000");
        // Debit
        if (row.debit > 0)
          doc.text(fmtAmt(row.debit), colX[4] + CP, y + ROW_PAD, {
            width: colW[4] - CP * 2,
            align: "right",
            lineBreak: false,
          });
        // Credit
        if (row.credit > 0)
          doc.text(fmtAmt(row.credit), colX[5] + CP, y + ROW_PAD, {
            width: colW[5] - CP * 2,
            align: "right",
            lineBreak: false,
          });
        // Row note (kept for backward compat)
        if (row.rowNote) {
          doc
            .fillColor("#666666")
            .font("Helvetica-Oblique")
            .fontSize(6)
            .text(`↳ ${row.rowNote}`, colX[2] + CP + 2, y + rowH - 9, {
              width: colW[2] + colW[3] + colW[4] + colW[5] - CP * 2,
              lineBreak: false,
            });
          doc.fillColor("#000000");
        }

        y += rowH;
      });

      // ── Separator ──
      ensureSpace(55);
      y += 4;
      doc
        .moveTo(MARGIN, y)
        .lineTo(MARGIN + CONTENT_W, y)
        .lineWidth(0.75)
        .strokeColor("#888888")
        .stroke();
      y += 6;

      // ── TOTAL row ──
      ensureSpace(18);
      doc.rect(MARGIN, y, CONTENT_W, 16).fill("#1F3864");
      doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(FS);
      doc.text("TOTAL", colX[2] + CP, y + 4, { width: colW[2] - CP * 2, lineBreak: false });
      doc.text(fmtAmt(totalDr) || "$0", colX[4] + CP, y + 4, {
        width: colW[4] - CP * 2,
        align: "right",
        lineBreak: false,
      });
      doc.text(fmtAmt(totalCr) || "$0", colX[5] + CP, y + 4, {
        width: colW[5] - CP * 2,
        align: "right",
        lineBreak: false,
      });
      y += 18;

      // ── Closing Balance row ──
      ensureSpace(18);
      doc.rect(MARGIN, y, CONTENT_W, 16).fill("#EFF3FB");
      doc.fillColor("#000000").font("Helvetica-Bold").fontSize(FS);
      doc.text("Closing Balance", colX[2] + CP, y + 4, { width: colW[2] - CP * 2, lineBreak: false });
      const closingStr = fmtBalance(closingBalance, closingBalanceSide);
      if (closingBalanceSide === "Dr") {
        doc.text(closingStr, colX[4] + CP, y + 4, { width: colW[4] - CP * 2, align: "right", lineBreak: false });
      } else {
        doc.text(closingStr, colX[5] + CP, y + 4, { width: colW[5] - CP * 2, align: "right", lineBreak: false });
      }
      y += 20;

      // ── Statement note ──
      if (customer.statementNote) {
        doc.font("Helvetica").fontSize(FS);
        const noteH = Math.max(16, doc.heightOfString(customer.statementNote, { width: CONTENT_W - 50 }) + 8);
        ensureSpace(noteH);
        doc.rect(MARGIN, y, CONTENT_W, noteH).fill("#F4F6FB");
        doc
          .fillColor("#333333")
          .font("Helvetica-Bold")
          .fontSize(FS)
          .text("Note:", MARGIN + 2, y + 4, { width: 38, lineBreak: false });
        doc
          .font("Helvetica")
          .fontSize(FS)
          .text(customer.statementNote, MARGIN + 42, y + 4, { width: CONTENT_W - 50, lineBreak: true });
        doc.fillColor("#000000");
      }

      doc.end();
    } catch (error: unknown) {
      logger.error("Error exporting customer statement PDF:", { error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function statementPeriod(dateFromParam: string, dateToParam: string, fmtDate: (d: string) => string) {
  const periodParts: string[] = [];
  if (dateFromParam || dateToParam) {
    periodParts.push(
      `Period: ${dateFromParam ? fmtDate(dateFromParam) : "Start"} – ${dateToParam ? fmtDate(dateToParam) : "End"}`
    );
  }
  return periodParts;
}
