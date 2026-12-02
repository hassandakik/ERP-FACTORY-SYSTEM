// Extracted from ./productHistoryRoutes.ts
import type { Express, Request, Response } from "express";
import { parseId, parseOptionalId } from "../../../lib/parseId";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryBaleProducts, factoryBales } from "@shared/schema";
import { eq, and, desc, sql, inArray, isNull, not } from "drizzle-orm";
import { withCurrentBaleOrderState } from "../../../services/factory/baleCurrentOrderState";

export function registerProductLocationHistoryRoutes(app: Express) {
  app.get(
    "/api/factory/bale-product-history/:productId/:locationId/:year/:month",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const productId = parseId(req.params.productId);

        if (productId === null) return res.status(400).json({ message: "Invalid id" });
        const locationId = parseId(req.params.locationId);
        if (locationId === null) return res.status(400).json({ message: "Invalid id" });
        const year = parseId(req.params.year);
        if (year === null) return res.status(400).json({ message: "Invalid id" });
        const month = parseId(req.params.month);
        if (month === null) return res.status(400).json({ message: "Invalid id" });

        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month, 1);

        const bales = await db
          .select({
            id: factoryBales.id,
            baleCode: factoryBales.baleCode,
            referenceNumber: factoryBales.referenceNumber,
            weightKg: factoryBales.weightKg,
            costPerKg: factoryBales.costPerKg,
            totalCost: factoryBales.totalCost,
            status: factoryBales.status,
            createdAt: factoryBales.createdAt,
          })
          .from(factoryBales)
          .where(
            and(
              eq(factoryBales.companyId, companyId),
              eq(factoryBales.productId, productId),
              eq(factoryBales.erpLocationId, locationId),
              isNull(factoryBales.deletedAt),
              sql`${factoryBales.createdAt} >= ${startDate}`,
              sql`${factoryBales.createdAt} < ${endDate}`,
              not(inArray(factoryBales.status, ["DELETED", "REMOVED"]))
            )
          )
          .orderBy(desc(factoryBales.createdAt));

        const [product] = await db
          .select({ sellingPrice: factoryBaleProducts.sellingPrice })
          .from(factoryBaleProducts)
          .where(and(eq(factoryBaleProducts.id, productId), eq(factoryBaleProducts.companyId, companyId)));

        res.json({
          bales: await withCurrentBaleOrderState(bales, companyId),
          sellingPrice: product?.sellingPrice || "0",
        });
      } catch (error: unknown) {
        logger.error("Error fetching monthly bale details:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get(
    "/api/factory/bale-product-history/:productId/:locationId/all-bales",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const productId = parseId(req.params.productId);

        if (productId === null) return res.status(400).json({ message: "Invalid id" });
        const locationId = parseId(req.params.locationId);
        if (locationId === null) return res.status(400).json({ message: "Invalid id" });
        const year = req.query.year ? parseOptionalId(req.query.year) : null;

        const conditions = [
          eq(factoryBales.companyId, companyId),
          eq(factoryBales.productId, productId),
          eq(factoryBales.erpLocationId, locationId),
          isNull(factoryBales.deletedAt),
          not(inArray(factoryBales.status, ["DELETED", "REMOVED"])),
        ];

        if (year) {
          const startDate = new Date(year, 0, 1);
          const endDate = new Date(year + 1, 0, 1);
          conditions.push(sql`${factoryBales.createdAt} >= ${startDate}`);
          conditions.push(sql`${factoryBales.createdAt} < ${endDate}`);
        }

        const bales = await db
          .select({
            id: factoryBales.id,
            baleCode: factoryBales.baleCode,
            referenceNumber: factoryBales.referenceNumber,
            weightKg: factoryBales.weightKg,
            costPerKg: factoryBales.costPerKg,
            totalCost: factoryBales.totalCost,
            status: factoryBales.status,
            createdAt: factoryBales.createdAt,
          })
          .from(factoryBales)
          .where(and(...conditions))
          .orderBy(desc(factoryBales.createdAt));

        const [product] = await db
          .select({ sellingPrice: factoryBaleProducts.sellingPrice })
          .from(factoryBaleProducts)
          .where(and(eq(factoryBaleProducts.id, productId), eq(factoryBaleProducts.companyId, companyId)));

        res.json({
          bales: await withCurrentBaleOrderState(bales, companyId),
          sellingPrice: product?.sellingPrice || "0",
        });
      } catch (error: unknown) {
        logger.error("Error fetching all bale details:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
