// Extracted from ./suppliers.ts
import type { Request, Response } from "express";
import { errorStatus, getErrorMessage } from "../../../../lib/httpHandlers";
import { ZodError } from "zod";
import { accountHistoryErrorResponse, requestRole } from "../../../../services/accounting/account/accountHistoryPolicy";
import { FactorySupplierWriteError } from "../../../../services/factory/suppliers/crud/factorySupplierWrites";
import { getSessionUserId } from "../../../../lib/requestContext";

export function factorySupplierActor(req: Request) {
  return {
    userId: getSessionUserId(req),
    username: req.session.username || "unknown",
    role: requestRole(req),
  };
}

export function sendFactorySupplierWriteError(res: Response, error: unknown, fallback: number) {
  const refused = accountHistoryErrorResponse(error);
  if (refused) return res.status(refused.status).json(refused.body);
  if (error instanceof FactorySupplierWriteError) return res.status(error.status).json({ message: error.message });
  if (error instanceof ZodError) return res.status(400).json({ message: getErrorMessage(error) });
  return res.status(errorStatus(error, fallback)).json({ message: getErrorMessage(error) });
}
