// Extracted from ./spSalesRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { sendBoundedList } from "../../lib/sqlListPage";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { eq, and, gt, asc, count } from "drizzle-orm";
import { spStockMovements } from "@shared/schema";
import { requireSpCompany } from "./spHelpers";

export function registerSpStockRoutes(app: Express) {
  app.get("/api/sp/stock", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const scope = and(eq(spStockMovements.companyId, companyId), gt(spStockMovements.qtyRemaining, "0"));
      return await sendBoundedList(req, res, {
        rows: (limit, offset) =>
          db
            .select()
            .from(spStockMovements)
            .where(scope)
            .orderBy(asc(spStockMovements.createdAt), asc(spStockMovements.id))
            .limit(limit)
            .offset(offset),
        count: async () => (await db.select({ n: count() }).from(spStockMovements).where(scope))[0]?.n ?? 0,
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/sp/stock/all", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const scope = eq(spStockMovements.companyId, companyId);
      return await sendBoundedList(req, res, {
        rows: (limit, offset) =>
          db
            .select()
            .from(spStockMovements)
            .where(scope)
            .orderBy(asc(spStockMovements.createdAt), asc(spStockMovements.id))
            .limit(limit)
            .offset(offset),
        count: async () => (await db.select({ n: count() }).from(spStockMovements).where(scope))[0]?.n ?? 0,
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
