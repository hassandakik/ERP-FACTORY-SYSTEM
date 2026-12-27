/**
 * workerStatementRoutes: WorkerRepaymentDelete endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { parseId, parseOptionalId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";

import { requireAuth } from "../../../auth";
import { z } from "zod";
import { identityOnlyBody, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";

import { getFactoryCompanyId } from "./_helpers";

import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { getSessionUserId } from "../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { deleteAdvanceRepayment } from "../../../services/payroll/worker-statement/deleteAdvanceRepayment";

// The handler reads an optional ?companyId and parses the id itself.
const deleteRepaymentInput = {
  params: z.strictObject({ id: stringParam }),
  query: z.strictObject({ companyId: z.string().optional() }),
  body: identityOnlyBody,
} satisfies RequestSchemas;

export function registerWorkerRepaymentDeleteRoutes(app: Express) {
  app.delete(
    "/api/factory/advance-repayments/:id",
    requireAuth,
    validateRequest(deleteRepaymentInput),
    async (req: Request, res: Response) => {
      try {
        const currentRole = req.session.currentRole;
        if (!hasRolePermission(currentRole, "company.privileged")) {
          return res.status(403).json({ message: "Only Admin or Owner can delete repayments" });
        }
        const companyId = req.query.companyId ? parseOptionalId(req.query.companyId) : getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const repaymentId = parseId(req.params.id);
        if (repaymentId === null) return res.status(400).json({ message: "Invalid id" });

        // Wave 7: the repayment, its receipt voucher (RECEIPT-REPAY-{id}-* or
        // REPAY-SAL-{id}-*, Dr cash / Cr Factory Worker Advances), the restored
        // advance balance, the daybook row and the audit row commit together.
        // Before, the voucher was left behind, so the advance account kept a
        // credit the repayment no longer had.
        const result = await deleteAdvanceRepayment({
          repaymentId,
          companyId,
          retirementActor: sessionRetirementActor(req),
          clientDate: getClientDate(req),
          sessionUserId: req.session.userId,
          userId: getSessionUserId(req),
          sessionUsername: req.session.username,
        });

        res.json({
          message: "Repayment deleted",
          ...result,
        });
      } catch (error: unknown) {
        logger.error("Error deleting repayment:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
