/**
 * factoryPayrollRoutes: FactoryPayrollUpdate endpoints. The update itself is
 * services/payroll/factoryPayrollUpdate.ts; this handler parses and answers.
 */
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import type { Database } from "../../db";
import type { Express, Request, Response, RequestHandler } from "express";
import { validateRequest } from "../../lib/validateRequest";
import { updateFactoryPayrollInput } from "./factoryPayrollWriteSchemas";
import { errorStatus, getErrorMessage, HttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { getClientDate } from "../../lib/dateUtils";
import { parseId } from "../../lib/parseId";
import { updateFactoryPayroll } from "../../services/payroll/factoryPayrollUpdate";
import { PayrollServiceError } from "../../services/payroll/payrollServiceError";
import { registerFactoryPayrollUndoRoutes } from "./registerFactoryPayrollUndoRoutes";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerFactoryPayrollUpdateRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  app.patch(
    "/api/factory/payroll/:id",
    requireAuth,
    validateRequest(updateFactoryPayrollInput),
    async (req: Request, res: Response) => {
      try {
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const updated = await updateFactoryPayroll(db, {
          id,
          companyId,
          changes: req.body,
          clientDate: getClientDate(req),
          actor: { userId: getSessionUserId(req), username: req.session.username || getSessionUserId(req) },
        });
        res.json(updated);
      } catch (error: unknown) {
        const httpStatus = error instanceof HttpError ? error.statusCode : errorStatus(error);
        if (httpStatus >= 500) logger.error("Error updating payroll", { error });
        const details = error instanceof PayrollServiceError ? error.details : {};
        res.status(httpStatus).json({ message: getErrorMessage(error), ...details });
      }
    }
  );

  return registerFactoryPayrollUndoRoutes(app, requireAuth, db);
}
