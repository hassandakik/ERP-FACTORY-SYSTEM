import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireNonPOS } from "../../auth";
import { inventory, stockItems, locations } from "@shared/schema";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { _getCached, _setCached } from "../../services/shared/ttlCache";
import { getFinancialRatios } from "../../services/reports/financialReportsService";
import { registerSalesAndStockMovementReportRoutes } from "./registerSalesAndStockMovementReportRoutes";
import {
  openingClosingGrandTotal,
  sumCountedStockByItem,
  summarizeOpeningStockGroups,
  summarizeOpeningStockItems,
} from "./openingStockSummary";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import {
  resolveStockInSalesLocationIds,
  StockInSalesLocationAccessError,
} from "../../services/reports/stockInSalesLocationAccess";
import { readOfflineOpeningStock } from "../../services/reports/readOfflineOpeningStock";

export function registerStatsReportsRoutes(app: Express) {
  registerSalesAndStockMovementReportRoutes(app);
  registerContainerReportRoutes(app);
}

// Keep only the resolved locations that are still active in the company.
async function activeOpeningStockLocationIds(companyId: number, locationIds: number[]): Promise<number[]> {
  const activeLocations =
    locationIds.length === 0
      ? []
      : await db
          .select({ id: locations.id })
          .from(locations)
          .where(
            and(
              eq(locations.companyId, companyId),
              isNull(locations.deletedAt),
              inArray(locations.id, [...locationIds])
            )
          );
  return [...new Set(activeLocations.map((location) => location.id))];
}

function registerContainerReportRoutes(app: Express) {
  registerOfflineOpeningStockRoute(app);

  app.get("/api/reports/ratios", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const startDate =
        typeof req.query.startDate === "string" && req.query.startDate ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === "string" && req.query.endDate ? req.query.endDate : undefined;
      const cacheKey = `ratios:${companyId}:${startDate ?? ""}:${endDate ?? ""}`;
      const cached = _getCached(cacheKey);
      if (cached) return res.json(cached);
      // Wave 13 (R4): on the P&L and the balance sheet (see getFinancialRatios).
      const result = await getFinancialRatios(companyId, startDate, endDate);
      _setCached(cacheKey, result);
      res.json(result);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/reports/opening-stock-summary", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const { locationId } = req.query;
      const allStockGroups = await storage.getAllStockGroups(companyId);
      const allStockItems = await storage.getAllStockItems(companyId);
      const inventoryData = await db
        .select({
          stockItemId: inventory.stockItemId,
          quantity: inventory.quantity,
          averageRate: inventory.averageRate,
          totalValue: inventory.totalValue,
          locationId: inventory.locationId,
          locationName: locations.name,
        })
        .from(inventory)
        .innerJoin(locations, eq(inventory.locationId, locations.id))
        .where(
          and(
            eq(inventory.companyId, companyId),
            // Wave 11: the stock valuation policy (non-deleted locations, active or not).
            isNull(locations.deletedAt),
            ...(locationId && locationId !== "all" ? [eq(inventory.locationId, parseInt(locationId as string))] : [])
          )
        )
        .execute();

      const inventoryByItem = sumCountedStockByItem(inventoryData);

      const stockGroupSummary = summarizeOpeningStockGroups(allStockGroups, allStockItems, inventoryByItem);
      res.json({
        stockGroups: stockGroupSummary,
        grandTotal: openingClosingGrandTotal(stockGroupSummary),
        filters: { locationId: locationId || null },
        notes: {
          opening: "Opening balances are from stock item master data (not location-specific)",
          closing:
            locationId && locationId !== "all"
              ? "Closing balances are filtered by the selected location"
              : "Closing balances are aggregated across all locations",
        },
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/reports/opening-stock-summary/:stockGroupId/items", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const { stockGroupId } = req.params;
      const { locationId } = req.query;
      const groupItems = await db
        .select()
        .from(stockItems)
        .where(and(eq(stockItems.companyId, companyId), eq(stockItems.stockGroupId, parseInt(stockGroupId))))
        .execute();
      const itemIds = groupItems.map((item) => item.id);
      let inventoryData: Array<{ stockItemId: number; quantity: string; averageRate: string; totalValue: string }> = [];
      if (itemIds.length > 0) {
        const conditions = [
          eq(inventory.companyId, companyId),
          inArray(inventory.stockItemId, itemIds),
          // Wave 11: the stock valuation policy (non-deleted locations, active or not).
          isNull(locations.deletedAt),
        ];
        if (locationId && locationId !== "all")
          conditions.push(eq(inventory.locationId, parseInt(locationId as string)));
        inventoryData = await db
          .select({
            stockItemId: inventory.stockItemId,
            quantity: inventory.quantity,
            averageRate: inventory.averageRate,
            totalValue: inventory.totalValue,
          })
          .from(inventory)
          .innerJoin(locations, eq(inventory.locationId, locations.id))
          .where(and(...conditions))
          .execute();
      }
      const inventoryByItem = sumCountedStockByItem(inventoryData);
      const items = summarizeOpeningStockItems(groupItems, inventoryByItem);
      const stockGroup = await storage.getStockGroupById(parseInt(stockGroupId), companyId);
      res.json({
        items,
        grandTotal: openingClosingGrandTotal(items),
        stockGroup: stockGroup ? { id: stockGroup.id, code: stockGroup.code, name: stockGroup.name } : null,
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function registerOfflineOpeningStockRoute(app: Express) {
  app.get(
    "/api/offline-reports/opening-stock",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_inventory"),
    requirePageAccess("page_stock_items"),
    async (req, res) => {
      if (Object.keys(req.query).some((key) => key !== "locationIds")) {
        return res.status(400).json({ message: "Unsupported opening stock scope" });
      }
      const raw = req.query.locationIds;
      if (Array.isArray(raw) || (raw !== undefined && typeof raw !== "string")) {
        return res.status(400).json({ message: "Invalid opening stock location scope" });
      }
      if (raw === "") {
        return res.status(400).json({ message: "Invalid opening stock location scope" });
      }
      const parts = typeof raw === "string" && raw.length > 0 ? raw.split(",").map((value) => value.trim()) : [];
      if (
        parts.some((value) => !/^[1-9]\d*$/.test(value)) ||
        parts.length > 100 ||
        new Set(parts).size !== parts.length
      ) {
        return res.status(400).json({ message: "Invalid opening stock location scope" });
      }
      try {
        const context = await getActiveCompanyPermissionContext(req);
        const resolveLocations = async () => {
          let locationIds = await resolveStockInSalesLocationIds({
            companyId: context.companyId,
            userId: context.userId,
            role: context.role,
            currentLocationId: context.assignedLocationId,
            requestedLocationIds: parts.map(Number),
          });
          if (parts.length === 0) {
            locationIds = await activeOpeningStockLocationIds(context.companyId, locationIds);
          }
          return locationIds;
        };
        const locationIds = await resolveLocations();
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(
          await readOfflineOpeningStock(
            context.companyId,
            [...locationIds].sort((a, b) => a - b)
          )
        );
      } catch (error: unknown) {
        if (error instanceof StockInSalesLocationAccessError) {
          return res.status(error.statusCode).json({ message: error.message });
        }
        const message = getErrorMessage(error);
        const handleReportError = () => {
          if (message === "OFFLINE_OPENING_STOCK_LOCATION_SCOPE_INVALID") {
            return { value: res.status(403).json({ message: "Opening stock location scope is not available" }) };
          }
          if (message === "OFFLINE_OPENING_STOCK_SCOPE_INVALID") return { value: res.status(400).json({ message }) };
          if (message === "OFFLINE_OPENING_STOCK_SCOPE_TOO_LARGE") return { value: res.status(413).json({ message }) };
          return null;
        };
        const handleReportErrorResult = handleReportError();
        if (handleReportErrorResult) return handleReportErrorResult.value;
        return res.status(500).json({ message: "Failed to prepare opening stock" });
      }
    }
  );
}
