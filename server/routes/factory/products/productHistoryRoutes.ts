/**
 * factoryProductsRoutes: FactoryProductHistory endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, NextFunction, Request, Response } from "express";
import { parseId, parseOptionalId } from "../../../lib/parseId";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryBaleProducts, factoryBales, locations } from "@shared/schema";
import { eq, and, sql, inArray, not, isNull } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import {
  BALE_COMPLETED_ORDER_STATUSES,
  BALE_PENDING_ORDER_STATUSES,
  hasCurrentBaleOrder,
} from "../../../services/factory/baleCurrentOrderState";
import { registerProductLocationHistoryRoutes } from "./registerProductLocationHistoryRoutes";

export function registerFactoryProductHistoryRoutes(app: Express) {
  // Shared implementation for the monthly-overview query (year-level view).
  // Called by both the 2-segment route (year from ?year=) and the 3-segment route (year from path).
  async function baleProductHistoryByYear(
    req: import("express").Request,
    res: import("express").Response,
    companyId: number,
    productId: number,
    locationId: number,
    year: number
  ) {
    try {
      const [product] = await db
        .select({
          id: factoryBaleProducts.id,
          name: factoryBaleProducts.name,
          articleCode: factoryBaleProducts.articleCode,
          weightPerBaleKg: factoryBaleProducts.weightPerBaleKg,
          sellingPrice: factoryBaleProducts.sellingPrice,
        })
        .from(factoryBaleProducts)
        .where(and(eq(factoryBaleProducts.id, productId), eq(factoryBaleProducts.companyId, companyId)));

      if (!product) return res.status(404).json({ message: "Product not found" });

      const [location] = await db
        .select({ id: locations.id, name: locations.name })
        .from(locations)
        .where(eq(locations.id, locationId));

      if (!location) return res.status(404).json({ message: "Location not found" });

      const monthNames = [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
      ];

      const startDate = new Date(year, 0, 1);
      const endDate = new Date(year + 1, 0, 1);
      const sellingPricePerBale = toMoney(product.sellingPrice).toNumber();
      const completedOrder = hasCurrentBaleOrder(companyId, BALE_COMPLETED_ORDER_STATUSES);
      const pendingOrder = hasCurrentBaleOrder(companyId, BALE_PENDING_ORDER_STATUSES);
      const isOut = sql<boolean>`(${factoryBales.status} IN ('SOLD','REMOVED','DELETED','DISPATCHED')
        OR (${factoryBales.status} = 'IN_STOCK' AND ${completedOrder}))`;
      const isPending = sql<boolean>`(${factoryBales.status} = 'IN_STOCK'
        AND ${pendingOrder} AND NOT ${completedOrder})`;
      const isAvailable = sql<boolean>`(${factoryBales.status} = 'IN_STOCK'
        AND NOT ${hasCurrentBaleOrder(companyId)})`;

      const rows = await db
        .select({
          month: sql<number>`EXTRACT(MONTH FROM ${factoryBales.createdAt})`.as("month"),
          balesIn: sql<number>`COUNT(*)::int`.as("bales_in"),
          balesOut: sql<number>`SUM(CASE WHEN ${isOut} THEN 1 ELSE 0 END)::int`.as("bales_out"),
          balesNet: sql<number>`SUM(CASE WHEN ${isAvailable} THEN 1 ELSE 0 END)::int`.as("bales_net"),
          balesLoading: sql<number>`SUM(CASE WHEN ${isPending} THEN 1 ELSE 0 END)::int`.as("bales_loading"),
          totalWeightIn: sql<number>`COALESCE(SUM(${factoryBales.weightKg}::numeric), 0)`.as("total_weight_in"),
          totalWeightOut:
            sql<number>`COALESCE(SUM(CASE WHEN ${isOut} THEN ${factoryBales.weightKg}::numeric ELSE 0 END), 0)`.as(
              "total_weight_out"
            ),
          totalWeightInStock:
            sql<number>`COALESCE(SUM(CASE WHEN ${isAvailable} THEN ${factoryBales.weightKg}::numeric ELSE 0 END), 0)`.as(
              "total_weight_in_stock"
            ),
          totalCost: sql<number>`COALESCE(SUM(${factoryBales.totalCost}::numeric), 0)`.as("total_cost"),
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
        .groupBy(sql`EXTRACT(MONTH FROM ${factoryBales.createdAt})`)
        .orderBy(sql`EXTRACT(MONTH FROM ${factoryBales.createdAt})`);

      // Grand Total Net uses the same available-bale predicate across all years.
      const [inStockSnapshot] = await db
        .select({
          balesNet: sql<number>`COUNT(*)::int`.as("bales_net"),
          totalWeightNet: sql<number>`COALESCE(SUM(${factoryBales.weightKg}::numeric), 0)`.as("total_weight_net"),
        })
        .from(factoryBales)
        .where(
          and(
            eq(factoryBales.companyId, companyId),
            eq(factoryBales.productId, productId),
            eq(factoryBales.erpLocationId, locationId),
            isNull(factoryBales.deletedAt),
            isAvailable
          )
        );

      const realInStockCount = Number(inStockSnapshot?.balesNet ?? 0);
      const realInStockWeightKg = Number(inStockSnapshot?.totalWeightNet ?? 0);

      const monthlyData = rows.map((r) => {
        const balesIn = Number(r.balesIn);
        const balesOut = Number(r.balesOut);
        const balesLoading = Number(r.balesLoading);
        const balesNet = Number(r.balesNet);
        const totalWeightIn = Number(r.totalWeightIn);
        const totalWeightOut = Number(r.totalWeightOut);
        const totalWeightInStock = Number(r.totalWeightInStock);
        return {
          month: Number(r.month),
          monthName: monthNames[Number(r.month) - 1],
          baleCount: balesIn,
          balesIn,
          balesOut,
          balesPending: balesLoading,
          balesNet,
          totalWeight: totalWeightIn,
          totalWeightOut,
          totalWeightNet: totalWeightInStock,
          totalCost: Number(r.totalCost),
          totalSellingValue: balesNet * sellingPricePerBale,
        };
      });

      // Sum per-month movements for the grand total row (except Net/KG-Net/Value which use snapshot)
      const grandTotalMovements = monthlyData.reduce(
        (acc, m) => ({
          baleCount: acc.baleCount + m.balesIn,
          balesIn: acc.balesIn + m.balesIn,
          balesOut: acc.balesOut + m.balesOut,
          balesPending: acc.balesPending + m.balesPending,
          totalWeight: acc.totalWeight + m.totalWeight,
          totalWeightOut: acc.totalWeightOut + m.totalWeightOut,
          totalCost: acc.totalCost + m.totalCost,
        }),
        { baleCount: 0, balesIn: 0, balesOut: 0, balesPending: 0, totalWeight: 0, totalWeightOut: 0, totalCost: 0 }
      );

      // Grand Total Net and KG Net come from the live IN_STOCK snapshot (matches Location Inventory)
      const grandTotal = {
        ...grandTotalMovements,
        balesNet: realInStockCount,
        totalWeightNet: realInStockWeightKg,
        totalSellingValue: realInStockCount * sellingPricePerBale,
      };

      res.json({ product, location, year, monthlyData, grandTotal });
    } catch (error: unknown) {
      logger.error("Error fetching bale product history:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  }

  // 2-segment route: year from ?year= query param (legacy / default-year usage)
  app.get(
    "/api/factory/bale-product-history/:productId/:locationId",
    requireAuth,
    async (req: Request, res: Response) => {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const productId = parseId(req.params.productId);
      if (productId === null) return res.status(400).json({ message: "Invalid id" });
      const locationId = parseId(req.params.locationId);
      if (locationId === null) return res.status(400).json({ message: "Invalid id" });
      const year = parseOptionalId(req.query.year) || new Date().getFullYear();
      return baleProductHistoryByYear(req, res, companyId, productId, locationId, year);
    }
  );

  // 3-segment route: year in path — this is what the frontend actually calls
  // e.g. GET /api/factory/bale-product-history/3538/142/2026
  // Express 5 no longer accepts inline regex constraints in route paths.
  // Explicitly pass the static all-bales route through below instead.
  app.get(
    "/api/factory/bale-product-history/:productId/:locationId/:year",
    requireAuth,
    async (req: Request, res: Response, next: NextFunction) => {
      if (req.params.year === "all-bales") return next();
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const productId = parseId(req.params.productId);
      if (productId === null) return res.status(400).json({ message: "Invalid id" });
      const locationId = parseId(req.params.locationId);
      if (locationId === null) return res.status(400).json({ message: "Invalid id" });
      const year = parseInt(req.params.year, 10);
      if (isNaN(year) || year < 2000 || year > 2100) return res.status(400).json({ message: "Invalid year" });
      return baleProductHistoryByYear(req, res, companyId, productId, locationId, year);
    }
  );

  registerProductLocationHistoryRoutes(app);
}
