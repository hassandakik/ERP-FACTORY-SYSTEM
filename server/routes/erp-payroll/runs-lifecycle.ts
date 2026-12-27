import { readPayrollCorrectionEligibility } from "../../services/payroll/payrollCorrectionEligibility";

/**
 * payrollRoutes: PayrollRunLifecycle endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { HttpError } from "../../lib/httpError";
import { eq, and } from "drizzle-orm";
import { db } from "../../db";

import { requireAuth, requireNonPOS } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { payrollRunActionInput } from "./payrollWriteSchemas";
import { erpPayrollRunItems, erpPayrollRuns } from "@shared/schema";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { undoPayrollRun } from "../../services/erp-payroll/undoPayrollRun";
import { diagnosePayrollRuns } from "../../services/erp-payroll/diagnosePayrollRuns";

export function registerPayrollRunLifecycleRoutes(app: Express) {
  // Delete a DRAFT payroll run
  app.delete(
    "/api/payroll/runs/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(payrollRunActionInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const runId = parseInt(req.params.id);
        const [run] = await db
          .select()
          .from(erpPayrollRuns)
          .where(and(eq(erpPayrollRuns.id, runId), eq(erpPayrollRuns.companyId, companyId)));
        if (!run) return res.status(404).json({ message: "Payroll run not found" });
        if (run.status === "PAID") return res.status(400).json({ message: "Cannot delete a paid run" });
        await db.delete(erpPayrollRunItems).where(eq(erpPayrollRunItems.runId, runId));
        await db.delete(erpPayrollRuns).where(eq(erpPayrollRuns.id, runId));
        res.json({ message: "Deleted" });
      } catch (e: unknown) {
        sendHttpError(res, e);
      }
    }
  );

  // ── Undo a PAID payroll run ───────────────────────────────────────────────
  app.post(
    "/api/payroll/runs/:id/undo",
    requireAuth,
    requireNonPOS,
    validateRequest(payrollRunActionInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const runId = parseInt(req.params.id);
        const [run] = await db
          .select()
          .from(erpPayrollRuns)
          .where(and(eq(erpPayrollRuns.id, runId), eq(erpPayrollRuns.companyId, companyId)));
        if (!run) return res.status(404).json({ message: "Payroll run not found" });
        if (run.status !== "PAID") return res.status(400).json({ message: "Only PAID runs can be undone" });
        const correction = await readPayrollCorrectionEligibility(companyId, runId, run.date, run.status, []);
        if (correction.locked || correction.revision)
          return res.status(409).json({
            code: "MANAGEMENT_PAYROLL_LOCKED",
            message: "Use Correct closed payroll; the original payment and deductions must remain intact.",
          });

        await undoPayrollRun({ companyId, runId });

        res.json({ message: "Payroll run reversed to draft" });
      } catch (e: unknown) {
        const status = e instanceof HttpError ? e.statusCode : 500;
        const code = (e as { code?: unknown } | null)?.code;
        res.status(status).json({ message: getErrorMessage(e), ...(typeof code === "string" ? { code } : {}) });
      }
    }
  );

  // ── Diagnostic: what does the server see for paid payroll runs? ──
  app.get("/api/payroll/runs/diagnostic", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      res.json(await diagnosePayrollRuns(companyId));
    } catch (e: unknown) {
      sendHttpError(res, e);
    }
  });
}
