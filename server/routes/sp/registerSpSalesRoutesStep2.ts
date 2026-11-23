// Extracted from ./spSalesRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { eq, and, gt, asc } from "drizzle-orm";
import { spStockMovements } from "@shared/schema";
import { requireSpCompany } from "./spHelpers";

export function registerSpSalesRoutesStep2(app: Express) {
  app.get("/api/sp/stock", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const movements = await db
        .select()
        .from(spStockMovements)
        .where(and(eq(spStockMovements.companyId, companyId), gt(spStockMovements.qtyRemaining, "0")))
        .orderBy(asc(spStockMovements.createdAt));

      res.json(movements);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/sp/stock/all", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const movements = await db
        .select()
        .from(spStockMovements)
        .where(eq(spStockMovements.companyId, companyId))
        .orderBy(asc(spStockMovements.createdAt));

      res.json(movements);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
