/**
 * workerStatementRoutes: WorkerStatementRead endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { eq, and, sql } from "drizzle-orm";
import { factoryPayrolls, factoryWorkerAdvances } from "@shared/schema";

import { getFactoryCompanyId } from "./_helpers";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import {
  loadWorkerAdvanceReceipts,
  loadWorkerStatementData,
  type WorkerStatementQuery,
} from "../../../services/payroll/workerStatementData";
import { buildWorkerStatementEntries } from "../../../services/payroll/workerStatementEntries";
import { PayrollServiceError } from "../../../services/payroll/payrollServiceError";
import { renderWorkerStatementPdf } from "./renderWorkerStatementPdf";

/** The statement request's worker, company and period; a 400 refusal for a bad id or no company. */
function statementQuery(req: Request): WorkerStatementQuery {
  const workerId = parseId(req.params.id);
  if (workerId === null) throw new PayrollServiceError(400, "Invalid id");
  if (isNaN(workerId)) throw new PayrollServiceError(400, "Invalid worker ID");
  const companyId = getFactoryCompanyId(req);
  if (!companyId) throw new PayrollServiceError(400, "No company selected");
  const { startDate, endDate } = req.query as { startDate?: string; endDate?: string };
  return { workerId, companyId, startDate, endDate };
}

export function registerWorkerStatementReadRoutes(app: Express) {
  app.get("/api/factory/workers/:id/statement", requireAuth, async (req: Request, res: Response) => {
    try {
      const { workerId, companyId, startDate, endDate } = statementQuery(req);

      const advanceConditions = [
        eq(factoryWorkerAdvances.workerId, workerId),
        eq(factoryWorkerAdvances.companyId, companyId),
      ];
      if (startDate) advanceConditions.push(sql`${factoryWorkerAdvances.advanceDate} >= ${startDate}`);
      if (endDate) advanceConditions.push(sql`${factoryWorkerAdvances.advanceDate} <= ${endDate}`);

      const advances = await db
        .select()
        .from(factoryWorkerAdvances)
        .where(and(...advanceConditions))
        .orderBy(factoryWorkerAdvances.advanceDate);

      const payrollConditions = [
        eq(factoryPayrolls.workerId, workerId),
        eq(factoryPayrolls.companyId, companyId),
        eq(factoryPayrolls.status, "PAID"),
      ];
      if (startDate) payrollConditions.push(sql`${factoryPayrolls.paidAt}::date >= ${startDate}`);
      if (endDate) payrollConditions.push(sql`${factoryPayrolls.paidAt}::date <= ${endDate}`);

      const payrolls = await db
        .select()
        .from(factoryPayrolls)
        .where(and(...payrollConditions))
        .orderBy(factoryPayrolls.paidAt);

      type WorkerStatementEntry = {
        entryId: number;
        voucherId: number;
        date: string;
        debitAmount: string;
        creditAmount: string;
        narration: string;
        voucherNumber: string;
        voucherType: string;
        voucherDate: string;
        voucherDescription: string;
        currency: string;
        runningBalance?: number;
      };
      const entries: WorkerStatementEntry[] = [];
      for (const adv of advances) {
        const buildEntriesEntry = () => ({
          entryId: adv.id,
          voucherId: adv.id,
          date: adv.advanceDate,
          debitAmount: adv.amount,
          creditAmount: "0",
          narration: adv.notes || "Advance payment",
          voucherNumber: `ADV-${adv.id}`,
          voucherType: "Advance",
          voucherDate: adv.advanceDate,
          voucherDescription: adv.notes || "Advance payment",
          currency: "USD",
        });
        entries.push(buildEntriesEntry());
      }

      const receipts = await loadWorkerAdvanceReceipts(companyId, workerId, startDate, endDate);
      for (const receipt of receipts) {
        const description = receipt.description || `Repayment of advance #${receipt.advanceId}`;
        entries.push({
          entryId: -receipt.id,
          voucherId: receipt.voucherId,
          date: receipt.date,
          debitAmount: "0",
          creditAmount: receipt.amount,
          narration: description,
          voucherNumber: receipt.voucherNumber,
          voucherType: "Receipt",
          voucherDate: receipt.date,
          voucherDescription: description,
          currency: "USD",
        });
      }

      for (const pr of payrolls) {
        const paidDate = pr.paidAt ? new Date(pr.paidAt).toISOString().split("T")[0] : pr.periodEnd;
        entries.push({
          entryId: 100000 + pr.id,
          voucherId: 100000 + pr.id,
          date: paidDate,
          debitAmount: "0",
          creditAmount: pr.netSalary || "0",
          narration: `Payroll ${pr.periodStart} to ${pr.periodEnd}`,
          voucherNumber: `PAY-${pr.id}`,
          voucherType: "Payroll",
          voucherDate: paidDate,
          voucherDescription: `Payroll ${pr.periodStart} to ${pr.periodEnd}`,
          currency: "USD",
        });
      }

      entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      // Exact running balance: a float total drifted on long statements.
      let runningBalance = new MoneyDecimal(0);
      for (const entry of entries) {
        runningBalance = runningBalance.plus(toMoney(entry.debitAmount)).minus(toMoney(entry.creditAmount));
        entry.runningBalance = runningBalance.toNumber();
      }

      res.json(entries);
    } catch (error: unknown) {
      if (error instanceof PayrollServiceError) return res.status(error.statusCode).json({ message: error.message });
      logger.error("Error fetching factory worker statement:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // ── Factory Worker Statement PDF ──────────────────────────────────────────
  app.get("/api/factory/workers/:id/statement-pdf", requireAuth, async (req: Request, res: Response) => {
    try {
      const { companyId, startDate, endDate, workerName, advances, payrolls, receipts } = await loadWorkerStatementData(
        statementQuery(req)
      );

      const workerStatementEntriesResult = await buildWorkerStatementEntries({
        advances,
        payrolls,
        receipts,
        companyId,
      });
      const { rowsWithBalance, co } = workerStatementEntriesResult;
      const workerStatementPdfResult = await renderWorkerStatementPdf({ co, startDate, endDate, workerName }, res);
      const { sym, fmtAmt, fmtDate, doc, wRenderText } = workerStatementPdfResult;

      const PAGE_H = 841.89;
      const MARGIN_BOTTOM = 60;
      const colX = [40, 110, 205, 370, 435, 500];
      const colW = [70, 95, 165, 65, 65, 55];
      const colHdr = ["DATE", "TYPE", "PARTICULARS", "DEBIT", "CREDIT", "BALANCE"];
      const colAln: Array<"left" | "right"> = ["left", "left", "left", "right", "right", "right"];
      const ROW_H = 14;
      const HDR_H = 15;

      const drawHdr = (yh: number) => {
        doc.rect(40, yh, 515, HDR_H).fill("#1F3864");
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7.5);
        colHdr.forEach((h, i) => doc.text(h, colX[i] + 2, yh + 3.5, { width: colW[i] - 4, align: colAln[i] }));
        doc.fillColor("#000000").font("Helvetica").fontSize(7.5);
      };

      const tableY = doc.y + 4;
      drawHdr(tableY);
      let y = tableY + HDR_H;

      // Opening row
      doc.rect(40, y, 515, ROW_H).fill("#F0F4FF");
      doc.fillColor("#000000").font("Helvetica").fontSize(7.5);
      doc.text("Opening Balance", colX[2] + 2, y + 3, { width: colW[2] - 4, align: "left" });
      doc.text("-", colX[3] + 2, y + 3, { width: colW[3] - 4, align: "right" });
      doc.text("-", colX[4] + 2, y + 3, { width: colW[4] - 4, align: "right" });
      doc.text(`${sym}0.00 Dr`, colX[5] + 2, y + 3, { width: colW[5] - 4, align: "right" });
      y += ROW_H;

      // Rows
      rowsWithBalance.forEach((row, idx) => {
        if (y + ROW_H > PAGE_H - MARGIN_BOTTOM) {
          doc.addPage();
          y = 40;
          drawHdr(y);
          y += HDR_H;
        }
        if (idx % 2 === 1) {
          doc.rect(40, y, 515, ROW_H).fill("#F8F8F8");
          doc.fillColor("#000000");
        }
        const bal = row.runningBalance;
        const balSide = bal >= 0 ? "Dr" : "Cr";
        wRenderText(fmtDate(row.date), colX[0] + 2, y + 3, colW[0] - 4, "left");
        wRenderText(row.type, colX[1] + 2, y + 3, colW[1] - 4, "left");
        wRenderText(row.description, colX[2] + 2, y + 3, colW[2] - 4, "left");
        doc.font("Helvetica").fontSize(7.5);
        doc.text(row.debit > 0 ? fmtAmt(row.debit) : "-", colX[3] + 2, y + 3, { width: colW[3] - 4, align: "right" });
        doc.text(row.credit > 0 ? fmtAmt(row.credit) : "-", colX[4] + 2, y + 3, { width: colW[4] - 4, align: "right" });
        doc.text(`${fmtAmt(bal)} ${balSide}`, colX[5] + 2, y + 3, { width: colW[5] - 4, align: "right" });
        y += ROW_H;
      });

      // Footer
      y += 3;
      doc.moveTo(40, y).lineTo(555, y).lineWidth(0.5).strokeColor("#888888").stroke();
      y += 5;
      const totD = rowsWithBalance.reduce((s, r) => s + r.debit, 0);
      const totC = rowsWithBalance.reduce((s, r) => s + r.credit, 0);
      const closing = rowsWithBalance.length > 0 ? rowsWithBalance[rowsWithBalance.length - 1].runningBalance : 0;
      const closingSide = closing >= 0 ? "Dr" : "Cr";

      if (y + 52 > PAGE_H - 20) {
        doc.addPage();
        y = 40;
      }
      doc.rect(40, y, 515, 16).fill("#EFF3FB");
      doc.fillColor("#000000").font("Helvetica").fontSize(8);
      doc.text("Current Period Total", colX[2] + 2, y + 4, { width: colW[2] - 4, align: "left" });
      doc.text(fmtAmt(totD), colX[3] + 2, y + 4, { width: colW[3] - 4, align: "right" });
      doc.text(fmtAmt(totC), colX[4] + 2, y + 4, { width: colW[4] - 4, align: "right" });
      y += 17;
      doc.rect(40, y, 515, 16).fill("#1F3864");
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(8);
      doc.text("Closing Balance", colX[2] + 2, y + 4, { width: colW[2] - 4, align: "left" });
      doc.text(`${fmtAmt(closing)} ${closingSide}`, colX[5] + 2, y + 4, { width: colW[5] - 4, align: "right" });

      doc.end();
    } catch (err: unknown) {
      if (err instanceof PayrollServiceError) return res.status(err.statusCode).json({ message: err.message });
      logger.error("Worker statement PDF error:", { error: err });
      if (!res.headersSent) res.status(500).json({ message: getErrorMessage(err) });
    }
  });
}
