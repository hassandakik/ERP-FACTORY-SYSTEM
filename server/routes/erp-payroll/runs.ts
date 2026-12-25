import { registerAdvanceDeductionReviewRoutes } from "./registerAdvanceDeductionReviewRoutes";
import { readPayrollCorrectionEligibilities } from "../../services/payroll/payrollCorrectionEligibility";
import { getSessionUserId } from "../../lib/requestContext";
/**
 * payrollRoutes: PayrollRun endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { groupBy } from "../../lib/groupBy";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { requireAuth, requireNonPOS } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { createPayrollRunInput } from "./payrollWriteSchemas";
import { erpPayrollRunItems, erpPayrollRuns } from "@shared/schema";
import { moneyString, sumMoney } from "../../lib/money";
import { snapshotNativePayrollRows } from "../../services/payroll/nativePayrollRun";
import { ZambiaVoucherRateError } from "../../services/accounting/zambia/zambiaVoucherRatePolicy";
import { payrollItemRows, payrollDeductionOf } from "../../services/payroll/payrollRunItems";
import { registerPayrollRunUpdateRoutes } from "./registerPayrollRunUpdateRoutes";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { sendBoundedList } from "../../lib/sqlListPage";

type PayrollRunRow = typeof erpPayrollRuns.$inferSelect;
type PayrollRunItemRow = typeof erpPayrollRunItems.$inferSelect;
type PayrollRunCorrection = Awaited<ReturnType<typeof readPayrollCorrectionEligibilities>>[number];

/** A page of the company's runs, newest first; items and correction states are read once for the whole list. */
async function listPayrollRuns(companyId: number, limit: number, offset: number) {
  const runs = await db
    .select()
    .from(erpPayrollRuns)
    .where(eq(erpPayrollRuns.companyId, companyId))
    .orderBy(desc(erpPayrollRuns.createdAt), desc(erpPayrollRuns.id))
    .limit(limit)
    .offset(offset);
  if (runs.length === 0) return [];
  const runIds = runs.map((run) => run.id);
  const itemRows = await db
    .select()
    .from(erpPayrollRunItems)
    .where(inArray(erpPayrollRunItems.runId, runIds))
    .orderBy(asc(erpPayrollRunItems.id));
  const itemsByRun = groupBy(itemRows, (item) => item.runId);
  const itemsOf = (runId: number) => itemsByRun.get(runId) ?? [];
  const corrections = await readPayrollCorrectionEligibilities(companyId, runs, itemsOf);
  return runs.map((run, index) => payrollRunListEntry(run, itemsOf(run.id), corrections[index]));
}

/** One listed run: its current (corrected) items and totals, the management
 * correction state and, once corrected, the original paid items. */
function payrollRunListEntry(run: PayrollRunRow, rawItems: PayrollRunItemRow[], correction: PayrollRunCorrection) {
  const items = correction.items.map((i) => ({ ...i, payrollDeduction: moneyString(payrollDeductionOf(i)) }));
  return {
    ...run,
    managementCorrection: {
      locked: correction.locked,
      available: correction.available,
      revision: correction.revision,
      paymentAccountId: correction.paymentAccountId,
      history: correction.revisions.map((r) => ({
        revision: r.revision,
        voucherId: r.voucherId,
        date: r.date,
        reason: r.reason,
      })),
    },
    originalItems: correction.revision ? rawItems : undefined,
    itemCount: items.length,
    totalNet: moneyString(sumMoney(items.map((i) => i.netPay))),
    totalBase: moneyString(sumMoney(items.map((i) => i.baseSalary))),
    items,
  };
}

export function registerPayrollRunRoutes(app: Express) {
  // ── ERP Payroll Runs (draft → paid workflow) ──────────────────────────────

  // Create a new payroll run (saves as DRAFT, no ledger entries yet)
  app.post(
    "/api/payroll/runs",
    requireAuth,
    requireNonPOS,
    validateRequest(createPayrollRunInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { date, notes, items } = req.body;
        if (!date || !Array.isArray(items) || items.length === 0)
          return res.status(400).json({ message: "date and items are required" });
        const checked = payrollItemRows(items, 0);
        if ("invalidEmployee" in checked)
          return res.status(400).json({ message: "Invalid payroll salary amounts", employee: checked.invalidEmployee });
        const rows = await snapshotNativePayrollRows(companyId, date, checked.rows);
        const createdAt = new Date().toISOString();
        const result = await db.transaction(async (tx) => {
          const [run] = await tx
            .insert(erpPayrollRuns)
            .values({ companyId, status: "DRAFT", date, notes: notes || null, createdAt })
            .returning();
          const saved = await tx
            .insert(erpPayrollRunItems)
            .values(rows.map((row) => ({ ...row, runId: run.id })))
            .returning();
          return { ...run, items: saved };
        });
        res.json(result);
      } catch (e: unknown) {
        res.status(e instanceof ZambiaVoucherRateError ? 409 : 500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // List payroll runs for current company
  app.get("/api/payroll/runs", requireAuth, requireNonPOS, async (req: Request, res: Response) => {
    try {
      // Accept companyId from query param (explicit) or fall back to session
      const paramCompanyId = req.query.companyId ? parseInt(req.query.companyId as string) : null;
      const sessionCompanyId = req.session.currentCompanyId;
      const companyId = paramCompanyId || sessionCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      // Validate that the requesting user has access to this company
      if (paramCompanyId && paramCompanyId !== sessionCompanyId) {
        const accessibleCompanyIds = await getAccessibleCompanyIds(getSessionUserId(req));
        if (!accessibleCompanyIds.has(paramCompanyId)) {
          return res.status(403).json({ message: "Access denied to this company" });
        }
      }

      await sendBoundedList(req, res, {
        rows: (limit, offset) => listPayrollRuns(companyId, limit, offset),
        count: () => db.$count(erpPayrollRuns, eq(erpPayrollRuns.companyId, companyId)),
      });
    } catch (e: unknown) {
      sendHttpError(res, e);
    }
  });

  registerPayrollRunUpdateRoutes(app);
  registerAdvanceDeductionReviewRoutes(app);
}
