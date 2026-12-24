/**
 * payrollCoreRoutes: PayrollGenerate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { payrollGenerateBulkInput } from "./payrollCoreSchemas";
import { getFactoryCompanyId } from "./_helpers";
import { PayrollPeriodOverlapError } from "../../../services/payroll/payrollPeriodOverlapPolicy";
import { generateBulkFactoryPayrolls } from "../../../services/payroll/factoryPayrollBulkGeneration";
import { PayrollServiceError } from "../../../services/payroll/payrollServiceError";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerPayrollGenerateRoutes(app: Express) {
  // POST /api/factory/payrolls/generate-bulk - Generate draft payrolls for multiple workers
  app.post(
    "/api/factory/payrolls/generate-bulk",
    requireAuth,
    validateRequest(payrollGenerateBulkInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const created = await generateBulkFactoryPayrolls({ companyId, request: req.body, actorSource: req });
        res.json({ created });
      } catch (error: unknown) {
        if (error instanceof PayrollServiceError) return res.status(error.statusCode).json({ message: error.message });
        const status = error instanceof PayrollPeriodOverlapError ? error.status : 500;
        res.status(status).json({ message: getErrorMessage(error) });
      }
    }
  );
}
