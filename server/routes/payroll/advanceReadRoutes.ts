/** Read routes of the factory advances (split out of advanceManagementRoutes.ts, each registered at its old position). */
import { parseId, parseOptionalId } from "../../lib/parseId";
import { sendHttpError } from "../../lib/httpHandlers";

import { logger } from "../../lib/logger";
import type { Express, Request, Response } from "express";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { eq, and } from "drizzle-orm";
import { factoryWorkerAdvances } from "@shared/schema";
import { sumMoney } from "../../lib/money";

import { getFactoryCompanyId } from "./advanceRouteHelpers";
import { loadUnvoucheredAdvances } from "../../services/factory/unvoucheredAdvances";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerUnvoucheredAdvancesRoute(app: Express): void {
  app.get("/api/factory/advances/unvouchered", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.query.companyId ? parseOptionalId(req.query.companyId) : getFactoryCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      res.json(await loadUnvoucheredAdvances(db, companyId));
    } catch (error: unknown) {
      logger.error("Error fetching unvouchered advances:", { error: error });
      sendHttpError(res, error);
    }
  });
}

export function registerWorkerAdvanceBalanceRoute(app: Express): void {
  app.get("/api/factory/workers/:id/advance-balance", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.query.companyId ? parseOptionalId(req.query.companyId) : getFactoryCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const workerId = parseId(req.params.id);
      if (workerId === null) return res.status(400).json({ message: "Invalid id" });

      const outstanding = await db
        .select()
        .from(factoryWorkerAdvances)
        .where(
          and(
            eq(factoryWorkerAdvances.companyId, companyId),
            eq(factoryWorkerAdvances.workerId, workerId),
            eq(factoryWorkerAdvances.fullyPaid, false)
          )
        );

      const totalBalance = sumMoney(outstanding.map((a) => a.remainingBalance));
      res.json({ totalBalance: totalBalance.toFixed(2), count: outstanding.length });
    } catch (error: unknown) {
      logger.error("Error fetching advance balance:", { error: error });
      sendHttpError(res, error);
    }
  });

  // POST /api/factory/advances/repay-by-month - Bulk repay all outstanding advances for a given month
}
