/**
 * Insurance journal direction repair (accounting audit wave 16 A).
 *
 *   GET  /api/insurance/admin/journal-direction/plan    Owner, read-only plan
 *   POST /api/insurance/admin/journal-direction/apply   Owner, { confirm: true, planHash }
 *
 * (It replaces POST /api/insurance/admin/repair-reversed-journals, Admin, whose
 * apply took a typed confirmation and no plan hash. The paths carry no
 * maintenance keyword, so the Owner is admitted: privilegedMaintenanceRoutePolicy
 * admits only Admin and Developer to "repair" paths.)
 *
 * Old generated insurance journals were posted Dr Insurance Expense / Cr the
 * member liability. The repair swaps debit and credit on such a voucher.
 *
 * It used to run when the routes registered (every boot), across every
 * company in maintenance scope — which also bypassed the closed-period guard —
 * with no audit. It now runs only from this reviewed tool:
 * - the preview lists every voucher and line it would change, with the
 *   amounts before and after, the vouchers it skips and why, and a plan hash;
 * - the apply runs for the current company only, in one transaction (company
 *   scope asserted, advisory lock), derives the plan again under row locks and
 *   applies it only when its hash is the reviewed one (409 PLAN_CHANGED);
 * - a voucher in a closed period (by its voucher date or effective date,
 *   COALESCE(effective_date, voucher_date)) is skipped (PERIOD_CLOSED) and the
 *   closed-period trigger still guards every line;
 * - each line's debit and credit swap together with its transaction and base
 *   amounts (the old swap left those on the old side of a non-USD line);
 * - one audit row in the transaction holds every line before and after.
 */
import type { Express, Request, Response } from "express";
import { requireAuth, requireRole } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { journalDirectionApplyInput } from "../shared/factoryInsuranceRouteSchemas";
import { closedPeriodErrorResponse } from "../../../lib/closedPeriodError";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { resolveRequestCompanyId } from "../../../services/security/requestCompanyScope";
import {
  PLAN_ROUTE,
  planInsuranceJournalDirectionRepair,
  APPLY_ROUTE,
  PLAN_HASH,
  applyInsuranceJournalDirectionRepair,
  InsuranceRepairRefusal,
} from "../../../services/factory/insurance-historical-repair/insuranceHistoricalRepairData";

export function registerInsuranceHistoricalRepairRoutes(app: Express): void {
  // Wave 16 (A): no repair runs when the routes register (it ran at every boot).
  app.get(PLAN_ROUTE, requireAuth, requireRole("Owner"), async (req: Request, res: Response) => {
    try {
      const companyId = resolveRequestCompanyId(req);
      res.json(await planInsuranceJournalDirectionRepair(companyId));
    } catch (error: unknown) {
      logger.error(`GET ${PLAN_ROUTE} error`, { error });
      sendHttpError(res, error);
    }
  });

  app.post(
    APPLY_ROUTE,
    requireAuth,
    requireRole("Owner"),
    validateRequest(journalDirectionApplyInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveRequestCompanyId(req);
        if (req.body?.confirm !== true) return res.status(400).json({ message: "Confirmation is required" });
        const planHash = req.body?.planHash;
        if (typeof planHash !== "string" || !PLAN_HASH.test(planHash)) {
          return res.status(400).json({ message: "The reviewed plan hash is required" });
        }
        const result = await applyInsuranceJournalDirectionRepair(companyId, {
          planHash,
          actor: {
            userId: String(req.session.userId ?? ""),
            username: req.session.username || String(req.session.userId ?? "unknown"),
          },
        });
        res.json(result);
      } catch (error: unknown) {
        if (error instanceof InsuranceRepairRefusal) {
          const status = error.code === "NOTHING_TO_APPLY" ? 400 : 409;
          return res.status(status).json({ code: error.code, message: error.message });
        }
        const closed = closedPeriodErrorResponse(error);
        if (closed) return res.status(closed.status).json(closed.body);
        logger.error(`POST ${APPLY_ROUTE} error`, { error });
        sendHttpError(res, error);
      }
    }
  );
}
