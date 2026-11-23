// Extracted from ./spSalesRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { eq, desc } from "drizzle-orm";
import { spSales, spSaleLines } from "@shared/schema";
import { requireSpCompany } from "./spHelpers";

export function registerSpSalesRoutesStep1(app: Express) {
  app.get("/api/sp/sales", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const sales = await db
        .select()
        .from(spSales)
        .where(eq(spSales.companyId, companyId))
        .orderBy(desc(spSales.createdAt));

      const lines = await db.select().from(spSaleLines).where(eq(spSaleLines.companyId, companyId));

      const result = sales.map((s) => ({
        ...s,
        lines: lines.filter((l) => l.saleId === s.id),
      }));

      res.json(result);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
