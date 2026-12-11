import type { Express, Request, Response } from "express";
import { runSourceCorrection } from "../../services/accounting/managementSourceRevisions";
import { requireAuth, requireNonPOS } from "../../auth";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { getErrorMessage } from "../../lib/httpHandlers";
import { HttpError } from "../../lib/httpError";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { sendVoucherCorrectionRefusal } from "../../services/accounting/voucherCorrection";
import { readDeductionReviewQueue, resolveDeductionReviewTx } from "../../services/payroll/advanceDeductionSources";
import { reassignAdvanceDeductionTx } from "../../services/payroll/closedAdvanceDeductionCorrection";
import { reassignAdvanceDeductionInput, resolveAdvanceDeductionReviewInput } from "./payrollWriteSchemas";

function sendError(res: Response, error: unknown) {
  if (sendVoucherCorrectionRefusal(res, error)) return;
  const code = (error as { code?: unknown } | null)?.code;
  res
    .status(error instanceof HttpError ? error.statusCode : 500)
    .json({ message: getErrorMessage(error), ...(typeof code === "string" ? { code } : {}) });
}

/** Reviewed attribution of legacy salary-advance deductions to their payroll
 * run (or as manual), and dated reassignment between advances. */
export function registerAdvanceDeductionReviewRoutes(app: Express) {
  app.get("/api/payroll/advance-deduction-review", requireAuth, requireNonPOS, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      res.json(await readDeductionReviewQueue(undefined, companyId));
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post(
    "/api/payroll/advance-deduction-review",
    requireAuth,
    requireNonPOS,
    validateRequest(resolveAdvanceDeductionReviewInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const { body } = validatedInput(req, resolveAdvanceDeductionReviewInput);
        const access = await getActiveCompanyPermissionContext(req);
        const actor = { userId: access.userId, username: req.session.username || "unknown", role: access.role };
        res.json(
          await runSourceCorrection((tx) =>
            resolveDeductionReviewTx(tx, { companyId, actor, reason: body.reason, decisions: body.decisions })
          )
        );
      } catch (error) {
        sendError(res, error);
      }
    }
  );

  app.post(
    "/api/salary-advances/deductions/:id/reassign",
    requireAuth,
    requireNonPOS,
    validateRequest(reassignAdvanceDeductionInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const { params, body } = validatedInput(req, reassignAdvanceDeductionInput);
        const access = await getActiveCompanyPermissionContext(req);
        const actor = { userId: access.userId, username: req.session.username || "unknown", role: access.role };
        res.json(
          await runSourceCorrection((tx) =>
            reassignAdvanceDeductionTx(tx, {
              companyId,
              deductionId: params.id,
              targetAdvanceId: body.targetAdvanceId,
              reason: body.reason,
              actor,
            })
          )
        );
      } catch (error) {
        sendError(res, error);
      }
    }
  );
}
