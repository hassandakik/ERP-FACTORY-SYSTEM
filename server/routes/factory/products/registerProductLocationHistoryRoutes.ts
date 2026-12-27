// Extracted from ./productHistoryRoutes.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { parseId, parseOptionalId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";

import { requireAuth } from "../../../auth";
import { factoryBales } from "@shared/schema";
import { eq, sql, inArray, isNull, not } from "drizzle-orm";

import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { loadProductLocationBales } from "../../../services/factory/products/loadProductLocationBales";
import { loadProductLocationMonth } from "../../../services/factory/products/loadProductLocationMonth";

export function registerProductLocationHistoryRoutes(app: Express) {
  app.get(
    "/api/factory/bale-product-history/:productId/:locationId/:year/:month",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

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

        res.json(await loadProductLocationMonth({ companyId, productId, locationId, startDate, endDate }));
      } catch (error: unknown) {
        logger.error("Error fetching monthly bale details:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  app.get(
    "/api/factory/bale-product-history/:productId/:locationId/all-bales",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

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

        res.json(await loadProductLocationBales({ conditions, productId, companyId }));
      } catch (error: unknown) {
        logger.error("Error fetching all bale details:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
