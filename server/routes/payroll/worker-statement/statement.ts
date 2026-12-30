/**
 * workerStatementRoutes: WorkerStatementRead endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { PDF } from "@shared/reportColors";
import { loadFileDates } from "../../../lib/fileDates";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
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
import { createPdfTable } from "../../../lib/pdfTable";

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
      sendHttpError(res, error);
    }
  });

  // ── Factory Worker Statement PDF ──────────────────────────────────────────
  app.get("/api/factory/workers/:id/statement-pdf", requireAuth, async (req: Request, res: Response) => {
    try {
      const { startDate, endDate, workerName, ...entries } = await loadWorkerStatementData(statementQuery(req));
      const { rowsWithBalance, co } = await buildWorkerStatementEntries(entries);
      const fileDates = await loadFileDates(req.session.userId);
      const { sym, fmtAmt, fmtDate, doc } = await renderWorkerStatementPdf(
        { co, startDate, endDate, workerName, fileDates },
        res
      );

      doc.y += 4;
      const table = createPdfTable(doc, {
        columns: [
          { header: "DATE", width: 70 },
          { header: "TYPE", width: 95 },
          { header: "PARTICULARS", width: 165 },
          { header: "DEBIT", width: 60, align: "right" },
          { header: "CREDIT", width: 60, align: "right" },
          { header: "BALANCE", width: 65, align: "right" },
        ],
        bottom: 781,
        fontSize: 7.5,
        header: { fill: PDF.brand, color: PDF.white },
        stripe: PDF.panel,
      });
      const balance = (amount: number) => `${fmtAmt(amount)} ${amount >= 0 ? "Dr" : "Cr"}`;

      table.row(["", "", "Opening Balance", "-", "-", `${sym}0.00 Dr`], { fill: PDF.panel });
      for (const row of rowsWithBalance) {
        table.row([
          fmtDate(row.date),
          row.type,
          row.description,
          row.debit > 0 ? fmtAmt(row.debit) : "-",
          row.credit > 0 ? fmtAmt(row.credit) : "-",
          balance(row.runningBalance),
        ]);
      }

      const totD = rowsWithBalance.reduce((s, r) => s + r.debit, 0);
      const totC = rowsWithBalance.reduce((s, r) => s + r.credit, 0);
      const closing = rowsWithBalance.length > 0 ? rowsWithBalance[rowsWithBalance.length - 1].runningBalance : 0;
      table.row(["", "", "Current Period Total", fmtAmt(totD), fmtAmt(totC)], {
        fill: PDF.brandSoft,
        fontSize: 8,
        height: 17,
        gap: 8,
        line: PDF.muted,
        keepWithNext: 16,
      });
      table.row(["", "", "Closing Balance", "", "", balance(closing)], {
        fill: PDF.brand,
        color: PDF.white,
        bold: true,
        fontSize: 8,
        height: 16,
      });

      doc.end();
    } catch (err: unknown) {
      if (err instanceof PayrollServiceError) return res.status(err.statusCode).json({ message: err.message });
      logger.error("Worker statement PDF error:", { error: err });
      if (!res.headersSent) sendHttpError(res, err);
    }
  });
}
