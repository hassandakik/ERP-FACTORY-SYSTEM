// Extracted from ./fiscalReviewRoutes.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import { z } from "zod";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { FiscalPeriodCloseError } from "../../storage/accounting/fiscal-periods";
import { FiscalReviewError } from "../../services/accounting/fiscal-review/fiscalReviewService";
import { knownError, knownErrorReply } from "../../lib/knownErrorReply";

// Shapes only: the handlers still parse with the schemas above and keep their FISCAL_* errors.
export const scopeFields = {
  periodStartDate: z.string(),
  periodEndDate: z.string(),
  retainedEarningsAccountId: z.union([z.number(), z.string()]),
  evidenceHash: z.string(),
};

export function allowedSignoff(req: Request, kind: "ACCOUNTING" | "OWNER") {
  const role = String(req.session.currentRole ?? "");
  const acceptable =
    kind === "OWNER" ? hasRolePermission(role, "company.owner") : hasRolePermission(role, "system.admin");
  if (!acceptable)
    throw new FiscalReviewError(
      "FISCAL_ROLE_REQUIRED",
      kind === "OWNER" ? "Owner signoff requires an Owner account" : "Accounting signoff requires Admin or Developer",
      403
    );
}

const replyToKnownError = knownErrorReply([
  knownError(FiscalReviewError),
  knownError(FiscalPeriodCloseError, { status: (error) => error.status, code: "FISCAL_CLOSE_REJECTED" }),
]);

export function failure(res: Response, error: unknown) {
  if (error instanceof z.ZodError)
    return res.status(400).json({
      code: "FISCAL_REVIEW_REQUEST_INVALID",
      message: error.issues.map((x) => x.message).join("; "),
    });
  if (replyToKnownError(res, error)) return;
  const code = (error as { code?: string })?.code;
  if (code === "23505")
    return res.status(409).json({
      code: "FISCAL_SIGNOFF_CONFLICT",
      message: "A current review signoff already exists for this period and role",
    });
  const message = getErrorMessage(error);
  if (/DATE_INVALID|PERIOD_INVALID|FUTURE_DATE/i.test(message))
    return res.status(400).json({ code: "FISCAL_REVIEW_DATE_INVALID", message });
  return sendHttpError(res, error, {
    code: "FISCAL_REVIEW_OPERATION_FAILED",
    message: "Fiscal review could not be completed; no closing journal was posted by this request",
  });
}
