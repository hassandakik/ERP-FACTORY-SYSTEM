import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { parseId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryContainerCommissions } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { registerContainerDutyConfirmRoute } from "./registerContainerDutyConfirmRoute";
import { registerPostOffloadChargeRoutes } from "./registerPostOffloadChargeRoutes";
import { registerPostOffloadChargeUpdateRoute } from "./registerPostOffloadChargeUpdateRoute";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerRawStockContainerRoutes(app: Express) {
  registerContainerDutyConfirmRoute(app);
  registerPostOffloadChargeRoutes(app);
  registerPostOffloadChargeUpdateRoute(app);

  app.get("/api/factory/container-commissions/:containerId", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const containerId = parseId(req.params.containerId);

      if (containerId === null) return res.status(400).json({ message: "Invalid id" });
      const results = await db
        .select()
        .from(factoryContainerCommissions)
        .where(
          and(
            eq(factoryContainerCommissions.companyId, companyId),
            eq(factoryContainerCommissions.containerId, containerId)
          )
        );

      res.json(results);
    } catch (error: unknown) {
      logger.error("Error fetching commissions:", { error: error });
      sendHttpError(res, error);
    }
  });
}
