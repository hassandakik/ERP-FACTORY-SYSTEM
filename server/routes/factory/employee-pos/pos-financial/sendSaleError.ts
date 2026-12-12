// The factory POS sale routes' error response.
import type { Response } from "express";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { HttpError } from "../../../../lib/httpError";
import { ActiveCompanyPermissionContextError } from "../../../../services/security/activeCompanyPermissionContext";
import { FactoryPosSaleRefusalError } from "../../../../services/accounting/factoryPosReceipt";

/** The route's error response: a posting refusal keeps its status and code. */
export function sendSaleError(res: Response, error: unknown) {
  if (error instanceof FactoryPosSaleRefusalError) return res.status(error.statusCode).json(error.body);
  if (error instanceof HttpError) return res.status(error.statusCode).json({ message: error.message });
  if (error instanceof ActiveCompanyPermissionContextError)
    return res.status(error.status).json({ message: error.message, code: error.code });
  return res.status(400).json({ message: getErrorMessage(error) });
}
