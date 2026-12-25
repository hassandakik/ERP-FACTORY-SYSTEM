import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth, requireRole } from "../../../auth";
import { getLockedRateDiagnosticsForCompany } from "../../../services/factory/rawStockLockedRate";
import { getFactoryCostingConsistencyReport } from "../../../services/factory/factoryCostingConsistencyService";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

function getFactoryCompanyId(req: import("express").Request): number | null {
  return resolveActiveCompanyId(req);
}

export function registerRawStockDiagnosticRoutes(app: Express) {
  app.get(
    "/api/factory/raw-stock/diagnostics/locked-rates",
    requireAuth,
    requireRole("Admin", "Developer"),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const rows = await getLockedRateDiagnosticsForCompany(companyId);
        return res.json(rows);
      } catch (error: unknown) {
        logger.error("Error running locked-rate diagnostics:", { error });
        return sendHttpError(res, error);
      }
    }
  );

  app.get(
    "/api/factory/raw-stock/diagnostics/costing-integrity",
    requireAuth,
    requireRole("Admin", "Developer"),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        return res.json(await getFactoryCostingConsistencyReport(companyId));
      } catch (error: unknown) {
        logger.error("Error running factory costing integrity diagnostics:", { error });
        return sendHttpError(res, error);
      }
    }
  );
}
