/**
 * rawStockBalanceRoutesLegacy: RawStockUnlinkedBale endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { factoryBales } from "@shared/schema";
import { eq, and, desc, sql, count } from "drizzle-orm";
import { sendBoundedList } from "../../../../lib/sqlListPage";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

export function registerRawStockUnlinkedBaleRoutes(app: Express) {
  // Get all bales with no mix batch link (unlinked / not yet sourced from raw stock)
  app.get("/api/factory/bales/unlinked", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const scope = and(
        eq(factoryBales.companyId, companyId),
        sql`${factoryBales.mixBatchId} IS NULL`,
        eq(factoryBales.status, "IN_STOCK")
      );
      const pageOfBales = (limit: number, offset: number) =>
        db
          .select({
            id: factoryBales.id,
            baleCode: factoryBales.baleCode,
            referenceNumber: factoryBales.referenceNumber,
            productName: factoryBales.productName,
            weightKg: factoryBales.weightKg,
            status: factoryBales.status,
            pressedAt: factoryBales.pressedAt,
          })
          .from(factoryBales)
          .where(scope)
          .orderBy(desc(factoryBales.pressedAt), desc(factoryBales.id))
          .limit(limit)
          .offset(offset);

      return await sendBoundedList(req, res, {
        rows: pageOfBales,
        count: async () => (await db.select({ n: count() }).from(factoryBales).where(scope))[0]?.n ?? 0,
      });
    } catch (error: unknown) {
      logger.error("Error fetching unlinked bales:", { error: error });
      sendHttpError(res, error);
    }
  });
}
