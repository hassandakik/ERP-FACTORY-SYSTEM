import { CustomDeleteWindowRefusal } from "../../services/security/customBusinessActionGate";
import type { Response } from "express";
import { closedPeriodErrorResponse } from "../../lib/closedPeriodError";
import { accountHistoryErrorResponse } from "../../services/accounting/account/accountHistoryPolicy";
import { SupplierRouteError, propertiesSupplierFenceMessage } from "../../services/suppliers/supplierErrors";

export function sendSupplierRouteError(res: Response, error: unknown, fallbackStatus: number): Response {
  if (error instanceof CustomDeleteWindowRefusal)
    return res.status(403).json({ code: error.code, message: error.message });
  if (error instanceof SupplierRouteError) {
    return res.status(error.statusCode).json({ message: error.message });
  }

  // An account-history refusal (wave 16 B): opening, company or type change on an account with lines.
  const refused = accountHistoryErrorResponse(error);
  if (refused) return res.status(refused.status).json(refused.body);
  // A closed-period or opening-balance lock refusal from the database (wave 12).
  const closedPeriod = closedPeriodErrorResponse(error);
  if (closedPeriod) return res.status(closedPeriod.status).json(closedPeriod.body);
  // A Properties cutover fence on the supplier row: send its own message, not the failed SQL.
  const fence = propertiesSupplierFenceMessage(error);
  if (fence) return res.status(409).json({ message: fence });
  const message = error instanceof Error ? error.message : String(error);
  return res.status(fallbackStatus).json({ message });
}
