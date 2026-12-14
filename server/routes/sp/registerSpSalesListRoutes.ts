// Extracted from ./spSalesRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { sendBoundedList } from "../../lib/sqlListPage";
import { db } from "../../db";
import { and, count, eq, desc, inArray } from "drizzle-orm";
import { requireAuth } from "../../auth";
import { spSales, spSaleLines } from "@shared/schema";
import { requireSpCompany } from "./spHelpers";

export function registerSpSalesListRoutes(app: Express) {
  app.get("/api/sp/sales", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const scope = eq(spSales.companyId, companyId);
      // Sale lines are loaded for the page of sales being sent only.
      return await sendBoundedList(req, res, {
        rows: async (limit, offset) => {
          const sales = await db
            .select()
            .from(spSales)
            .where(scope)
            .orderBy(desc(spSales.createdAt), desc(spSales.id))
            .limit(limit)
            .offset(offset);
          if (sales.length === 0) return [];
          const ids = sales.map((s) => s.id);
          const lines = await db
            .select()
            .from(spSaleLines)
            .where(and(eq(spSaleLines.companyId, companyId), inArray(spSaleLines.saleId, ids)));
          return sales.map((s) => ({
            ...s,
            lines: lines.filter((l) => l.saleId === s.id),
          }));
        },
        count: async () => (await db.select({ n: count() }).from(spSales).where(scope))[0]?.n ?? 0,
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
