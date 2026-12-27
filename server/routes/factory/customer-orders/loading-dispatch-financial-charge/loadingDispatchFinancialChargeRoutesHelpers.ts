// Extracted from ./loadingDispatchFinancialChargeRoutes.ts
import type { Request, Response } from "express";
import { getFactoryAccessState } from "../../../../lib/factoryAccessControl";
import { parseId } from "../../../../lib/parseId";
import { logger } from "../../../../lib/logger";
import { sendHttpError } from "../../../../lib/httpHandlers";
import {
  type Scope,
  fail,
  text,
  replyToKnownError,
} from "../../../../services/factory/customer-orders/loading-dispatch-financial-charge/loadingDispatchFinancialChargeHelpers";

export async function requestScope(req: Request): Promise<Scope> {
  const state = await getFactoryAccessState(req);
  if (!state?.hasFactoryAccess) fail(403, "FACTORY_ACCESS_REQUIRED", "Factory access required");
  const orderId = parseId(req.params.id);
  const dispatchId = parseId(req.params.dispatchId);
  if (orderId === null || dispatchId === null) fail(400, "INVALID_ID", "Invalid order or dispatch");
  const role = state.role.trim().toLowerCase();
  if (!["admin", "owner", "developer"].includes(role)) {
    fail(403, "FINANCIAL_ACCESS_REQUIRED", "Trip financial charges are available to Admin, Owner and Developer");
  }
  return {
    companyId: state.companyId,
    orderId,
    dispatchId,
    role,
    userId: state.userId,
    username: text(req.session.username || state.userId),
  };
}

export function sendFailure(res: Response, error: unknown) {
  if (replyToKnownError(res, error)) return;
  if ((error as { code?: string } | null)?.code === "42P01") {
    return res.status(503).json({
      code: "TRIP_FINANCIAL_SCHEMA_PENDING",
      message:
        "Trip financial tables are not installed yet. Apply the final TablePlus SQL package before using charges.",
    });
  }
  logger.error("Factory trip financial charge request failed", { error });
  return sendHttpError(res, error, {
    code: "TRIP_CHARGE_ERROR",
    message: "Unable to process Factory trip financial charges",
  });
}
