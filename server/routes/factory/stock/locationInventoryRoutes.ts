import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { authorizeFactoryPageAccess, sendFactoryAccessDenied } from "../../../lib/factoryAccessControl";
import { getActiveCompanyPermissionContext } from "../../../services/security/activeCompanyPermissionContext";
import { factoryCategories, factoryBaleProducts, factoryBales } from "@shared/schema";
import { eq, and, inArray, isNull, not } from "drizzle-orm";
import { amount, plus } from "./locationInventoryRoutesAmount";
import { registerLocationInventoryExcelExportRoute } from "./registerLocationInventoryExcelExportRoute";
import { hasCurrentBaleOrder } from "../../../services/factory/baleCurrentOrderState";
import { apiError } from "@shared/i18n/serverMessages";

export function registerFactoryLocationInventoryRoutes(app: Express) {
  registerLocationInventoryReadRoutes(app);
  registerLocationInventoryExcelExportRoute(app);
}

function registerLocationInventoryReadRoutes(app: Express) {
  app.get("/api/factory/location-inventory/:locationId", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const locationId = parseId(req.params.locationId);

      if (locationId === null) return res.status(400).json({ message: "Invalid id" });
      if (isNaN(locationId)) return res.status(400).json(apiError("INVALID_LOCATION_ID"));

      const bookView = req.query.view === "book";
      if (bookView) {
        // POS-only access to the shared availability endpoint is not permission
        // to browse all owned inventory or missing-stock records.
        const decision = await authorizeFactoryPageAccess(req, "factory/location-inventory");
        if (!decision.allowed) return sendFactoryAccessDenied(res, decision);
        const context = await getActiveCompanyPermissionContext(req);
        if (
          context.companyId !== companyId ||
          (context.assignedLocationId !== null && context.assignedLocationId !== locationId)
        ) {
          return res.status(403).json({ message: "Location is outside your assigned factory inventory." });
        }
      }

      const bales = await db
        .select()
        .from(factoryBales)
        .where(
          and(
            eq(factoryBales.companyId, companyId),
            eq(factoryBales.erpLocationId, locationId),
            bookView ? inArray(factoryBales.status, ["IN_STOCK", "LOST"]) : eq(factoryBales.status, "IN_STOCK"),
            isNull(factoryBales.deletedAt),
            not(hasCurrentBaleOrder(companyId))
          )
        );

      // Fetch ALL products for the company so we can also match by articleCode
      // (bales imported historically may have productId=null but articleCode set)
      const allProducts = await db
        .select()
        .from(factoryBaleProducts)
        .where(eq(factoryBaleProducts.companyId, companyId));

      const categoryIds = [...new Set(allProducts.map((p) => p.categoryId).filter((id): id is number => id != null))];
      const categories =
        categoryIds.length > 0
          ? await db
              .select()
              .from(factoryCategories)
              .where(and(eq(factoryCategories.companyId, companyId), inArray(factoryCategories.id, categoryIds)))
          : [];

      const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
      // Primary lookup: by product id
      const productById = new Map(allProducts.map((p) => [p.id, p]));
      // Fallback lookup: by articleCode (for bales where productId is null/0)
      const productByArticleCode = new Map<string, (typeof allProducts)[number]>();
      for (const p of allProducts) if (p.articleCode) productByArticleCode.set(p.articleCode.toLowerCase(), p);

      const getProduct = (bale: (typeof bales)[number]) => {
        const byId = bale.productId ? productById.get(bale.productId) : undefined;
        if (byId) return byId;
        return bale.articleCode ? productByArticleCode.get(bale.articleCode.toLowerCase()) : undefined;
      };

      const grouped = new Map<
        string,
        {
          productId: number;
          articleCode: string;
          productName: string;
          productNameAr: string | null;
          category: string | null;
          categoryId: number | null;
          quantity: number;
          totalWeight: number;
          totalCost: number;
          baleCount: number;
          loadingCount: number;
          sellingPrice: string;
          productionPrice: number;
          referenceNumbers: string[];
          lostCount?: number;
          lostWeight?: number;
          availableBaleCount?: number;
        }
      >();

      for (const b of bales) {
        const product = getProduct(b);
        const groupKey = product ? `p:${product.id}` : `a:${b.articleCode || b.baleCode || "unknown"}`;
        const existing = grouped.get(groupKey);
        const qty = amount(b.quantity, "1").toNumber();
        const weight = amount(b.weightKg).toNumber();
        const productionPrice = amount(product?.productionPrice).toNumber();
        const sellingPrice = String(product?.sellingPrice || "0");
        const categoryName = product?.categoryId
          ? categoryMap.get(product.categoryId) || b.category || null
          : b.category || null;
        const categoryId = product?.categoryId || null;
        const refNum: string = b.referenceNumber || "";
        const lost = b.status === "LOST";
        if (existing) {
          existing.quantity = plus(existing.quantity, qty);
          existing.totalWeight = plus(existing.totalWeight, weight);
          existing.totalCost = plus(existing.totalCost, productionPrice);
          existing.baleCount += 1;
          if (bookView) {
            existing.lostCount = (existing.lostCount ?? 0) + (lost ? 1 : 0);
            existing.lostWeight = plus(existing.lostWeight ?? 0, lost ? weight : 0);
            existing.availableBaleCount = (existing.availableBaleCount ?? 0) + (lost ? 0 : 1);
          }
          if (refNum) existing.referenceNumbers.push(refNum);
        } else {
          grouped.set(groupKey, {
            productId: product?.id || b.productId || 0,
            articleCode: product?.articleCode || b.articleCode || b.baleCode || "",
            productName: product?.name || b.productName || "Unknown",
            productNameAr: product?.nameAr || null,
            category: categoryName,
            categoryId,
            quantity: qty,
            totalWeight: weight,
            totalCost: productionPrice,
            baleCount: 1,
            // The query already returns net available stock; do not subtract loading twice.
            loadingCount: 0,
            sellingPrice,
            productionPrice,
            referenceNumbers: refNum ? [refNum] : [],
            ...(bookView
              ? { lostCount: lost ? 1 : 0, lostWeight: lost ? weight : 0, availableBaleCount: lost ? 0 : 1 }
              : {}),
          });
        }
      }

      const result = Array.from(grouped.values()).sort((a, b) => a.productName.localeCompare(b.productName));
      res.json(result);
    } catch (error: unknown) {
      logger.error("Error fetching factory location inventory:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Returns inventory with pending proforma reservations subtracted
  app.get("/api/factory/location-inventory/:locationId/available", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const locationId = parseId(req.params.locationId);

      if (locationId === null) return res.status(400).json({ message: "Invalid id" });
      if (isNaN(locationId)) return res.status(400).json(apiError("INVALID_LOCATION_ID"));

      // --- stock (same logic as base endpoint) ---
      const bales = await db
        .select()
        .from(factoryBales)
        .where(
          and(
            eq(factoryBales.companyId, companyId),
            eq(factoryBales.erpLocationId, locationId),
            eq(factoryBales.status, "IN_STOCK"),
            isNull(factoryBales.deletedAt),
            not(hasCurrentBaleOrder(companyId))
          )
        );

      const allProducts = await db
        .select()
        .from(factoryBaleProducts)
        .where(eq(factoryBaleProducts.companyId, companyId));
      const categoryIds = [...new Set(allProducts.map((p) => p.categoryId).filter((id): id is number => id != null))];
      const categories =
        categoryIds.length > 0
          ? await db
              .select()
              .from(factoryCategories)
              .where(and(eq(factoryCategories.companyId, companyId), inArray(factoryCategories.id, categoryIds)))
          : [];
      const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
      const productById = new Map(allProducts.map((p) => [p.id, p]));
      const productByArticleCode = new Map<string, (typeof allProducts)[number]>();
      for (const p of allProducts) if (p.articleCode) productByArticleCode.set(p.articleCode.toLowerCase(), p);
      const getProduct = (bale: (typeof bales)[number]) => {
        const byId = bale.productId ? productById.get(bale.productId) : undefined;
        if (byId) return byId;
        return bale.articleCode ? productByArticleCode.get(bale.articleCode.toLowerCase()) : undefined;
      };

      const grouped = new Map<
        string,
        {
          productId: number;
          articleCode: string;
          productName: string;
          productNameAr: string | null;
          category: string | null;
          categoryId: number | null;
          quantity: number;
          totalWeight: number;
          totalCost: number;
          baleCount: number;
          sellingPrice: string;
          productionPrice: number;
        }
      >();

      for (const b of bales) {
        const product = getProduct(b);
        const groupKey = product ? `p:${product.id}` : `a:${b.articleCode || b.baleCode || "unknown"}`;
        const existing = grouped.get(groupKey);
        const qty = amount(b.quantity, "1").toNumber();
        const weight = amount(b.weightKg).toNumber();
        const productionPrice = amount(product?.productionPrice).toNumber();
        const sellingPrice = String(product?.sellingPrice || "0");
        const categoryName = product?.categoryId
          ? categoryMap.get(product.categoryId) || b.category || null
          : b.category || null;
        const categoryId = product?.categoryId || null;
        if (existing) {
          existing.quantity = plus(existing.quantity, qty);
          existing.totalWeight = plus(existing.totalWeight, weight);
          existing.totalCost = plus(existing.totalCost, productionPrice);
          existing.baleCount += 1;
        } else {
          grouped.set(groupKey, {
            productId: product?.id || b.productId || 0,
            articleCode: product?.articleCode || b.articleCode || b.baleCode || "",
            productName: product?.name || b.productName || "Unknown",
            productNameAr: product?.nameAr || null,
            category: categoryName,
            categoryId,
            quantity: qty,
            totalWeight: weight,
            totalCost: productionPrice,
            baleCount: 1,
            sellingPrice,
            productionPrice,
          });
        }
      }

      // Return stock as-is — no reservation subtraction
      const result = Array.from(grouped.values())
        .map((item) => {
          return { ...item, reservedQty: 0, availableQty: item.baleCount, reservations: [] };
        })
        .sort((a, b) => a.productName.localeCompare(b.productName));

      res.json(result);
    } catch (error: unknown) {
      logger.error("Error fetching available factory location inventory:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
