import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { loadNetPositionFxActivity } from "../../../services/accounting/net-position-fx-activity/netPositionFxActivity";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";

import { registerNetPositionReportRoute } from "./registerNetPositionReportRoute";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerEmployeeNetPositionRoutes(app: Express) {
  // The Net Position evidence drill-down shares the parent page's Factory
  // permission boundary. It reads vouchers and rate changes but creates none.
  app.get("/api/factory/net-position/fx-activity", requireAuth, async (req: Request, res: Response) => {
    const companyId = resolveActiveCompanyId(req);
    if (!companyId) return sendNoCompanySelected(res);
    res.setHeader("Cache-Control", "private, no-store");
    try {
      return res.json(
        await loadNetPositionFxActivity({
          companyId,
          factory: true,
          from: req.query.from,
          to: req.query.to,
          view: req.query.view,
          sourceKey: req.query.sourceKey,
        })
      );
    } catch (error) {
      if (error instanceof Error && /Invalid history date|History start date|Invalid FX history/.test(error.message)) {
        return res.status(400).json({ message: error.message });
      }
      logger.error("Factory FX evidence history failed", { companyId, error });
      return sendHttpError(res, error);
    }
  });

  registerNetPositionReportRoute(app);

  // ─── Payroll Payable Breakdown (view-only, for Net Position page) ────────────
  // GET /api/factory/net-position/payroll-breakdown
  // Returns one row per active employee whose currentBalance > 0.
  // This endpoint is purely informational and does NOT affect any Net Position
  // calculation, account, or balance — it is read-only.
}
