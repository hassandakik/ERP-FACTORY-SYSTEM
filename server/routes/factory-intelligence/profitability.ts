/**
 * factoryIntelligenceRoutes: FactoryProfitability endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import type { Database } from "../../db";
import type { Express, Request, Response, RequestHandler } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { loadBaleProfitability, loadContainerProfitability } from "../../services/factory/factoryProfitabilityReports";

export function registerFactoryProfitabilityRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  app.get("/api/factory/profitability/bales", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const from = req.query.from as string;
      const to = req.query.to as string;
      if (!from || !to) return res.status(400).json({ message: "from and to dates are required" });

      res.json(await loadBaleProfitability(db, { companyId, from, to }));
    } catch (error: unknown) {
      logger.error("Error fetching bale profitability:", { error: error });
      sendHttpError(res, error);
    }
  });

  app.get("/api/factory/profitability/containers", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const from = req.query.from as string;
      const to = req.query.to as string;
      if (!from || !to) return res.status(400).json({ message: "from and to dates are required" });

      res.json(await loadContainerProfitability(db, { companyId, from, to }));
    } catch (error: unknown) {
      logger.error("Error fetching container profitability:", { error: error });
      sendHttpError(res, error);
    }
  });

  // ───────────────────────────────────────────────
  // 6. Alerts
  // ───────────────────────────────────────────────
}
