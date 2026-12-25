// Extracted from ./location-summary.ts
import type { Express } from "express";
import { getClientDate } from "../../../lib/dateUtils";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { toMoney } from "../../../lib/money";
import { inventory, stockItems, stockGroups } from "@shared/schema";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { handleLocationSummaryBandwidthProfile } from "./location-summary-bandwidth";

interface LocationFigures {
  quantity: number;
  rate: number;
  value: number;
}

/** The items with stock in any of the locations, and their total and average rate per location. */
function rollUpByLocation(
  stockItems: { id: number; code: string; name: string; uom: string }[],
  locationIds: number[],
  inventoryMap: Map<string, LocationFigures>
) {
  const locationData: Record<number, LocationFigures> = {};
  for (const locId of locationIds) locationData[locId] = { quantity: 0, rate: 0, value: 0 };

  const items: (Pick<(typeof stockItems)[number], "id" | "code" | "name" | "uom"> & {
    locationData: Record<number, LocationFigures>;
  })[] = [];
  for (const item of stockItems) {
    const itemLocationData: Record<number, LocationFigures> = {};
    let hasInventory = false;
    for (const locId of locationIds) {
      const inv = inventoryMap.get(`${locId}-${item.id}`);
      if (inv && inv.quantity !== 0) {
        hasInventory = true;
        itemLocationData[locId] = inv;
        locationData[locId].quantity += inv.quantity;
        locationData[locId].value += inv.value;
      } else {
        itemLocationData[locId] = { quantity: 0, rate: 0, value: 0 };
      }
    }
    if (hasInventory) {
      items.push({ id: item.id, code: item.code, name: item.name, uom: item.uom, locationData: itemLocationData });
    }
  }

  for (const totals of Object.values(locationData)) {
    if (totals.quantity > 0) totals.rate = totals.value / totals.quantity;
  }
  return { locationData, items };
}

export function registerLocationSummaryReadRoutes(app: Express) {
  // Stock Item Monthly Summary - Get aggregated monthly data for a stock item
  app.get("/api/location-summary", requireAuth, async (req, res) => {
    if (await handleLocationSummaryBandwidthProfile(req, res)) return;

    try {
      const companyId = req.query.companyId ? parseInt(req.query.companyId as string) : req.session.currentCompanyId;
      const locationIds = req.query.locationIds
        ? (req.query.locationIds as string).split(",").map((id) => parseInt(id))
        : [];
      const asOfDate = (req.query.asOfDate as string) || getClientDate(req);

      if (!companyId) {
        return res.status(400).json({ message: "Company ID is required" });
      }

      if (locationIds.length === 0) {
        return res.json({ stockGroups: [], grandTotals: {} });
      }

      // Get all stock groups for the company
      const allStockGroups = await db
        .select()
        .from(stockGroups)
        .where(and(eq(stockGroups.companyId, companyId), eq(stockGroups.active, true)))
        .orderBy(stockGroups.name);

      // Get all stock items with their groups (excluding deleted)
      const allStockItems = await db
        .select()
        .from(stockItems)
        .where(and(eq(stockItems.companyId, companyId), eq(stockItems.active, true), isNull(stockItems.deletedAt)))
        .orderBy(stockItems.name);

      // Get inventory for the selected locations
      const inventoryData = await db
        .select({
          locationId: inventory.locationId,
          stockItemId: inventory.stockItemId,
          quantity: inventory.quantity,
          averageRate: inventory.averageRate,
          totalValue: inventory.totalValue,
        })
        .from(inventory)
        .where(and(eq(inventory.companyId, companyId), inArray(inventory.locationId, locationIds)));

      // Lookup maps for inventory data; the value is the stored total_value
      // (wave 11), never quantity × the rounded average rate.
      const inventoryMap = new Map<string, { quantity: number; rate: number; value: number }>();
      for (const inv of inventoryData) {
        const key = `${inv.locationId}-${inv.stockItemId}`;
        const qty = toMoney(inv.quantity).toNumber();
        const rate = toMoney(inv.averageRate).toNumber();
        inventoryMap.set(key, {
          quantity: qty,
          rate: rate,
          value: toMoney(inv.totalValue).toNumber(),
        });
      }

      // Build response structure with stock groups containing items
      const result: Array<{
        id: number;
        code: string;
        name: string;
        locationData: Record<number, { quantity: number; rate: number; value: number }>;
        items: Array<{
          id: number;
          code: string;
          name: string;
          uom: string;
          locationData: Record<number, { quantity: number; rate: number; value: number }>;
        }>;
      }> = [];

      // Group stock items by their stockGroupId
      const itemsByGroup = new Map<number, typeof allStockItems>();
      const collectUngroupedItems = () => {
        const ungroupedItems: typeof allStockItems = [];

        for (const item of allStockItems) {
          if (item.stockGroupId) {
            const groupItems = itemsByGroup.get(item.stockGroupId);
            if (groupItems) groupItems.push(item);
            else itemsByGroup.set(item.stockGroupId, [item]);
          } else {
            ungroupedItems.push(item);
          }
        }
        return ungroupedItems;
      };
      const ungroupedItems = collectUngroupedItems();

      // Groups with stock somewhere, then the items that have no group
      for (const group of allStockGroups) {
        const rollup = rollUpByLocation(itemsByGroup.get(group.id) || [], locationIds, inventoryMap);
        if (rollup.items.length === 0) continue;
        result.push({ id: group.id, code: group.code, name: group.name, ...rollup });
      }
      const ungrouped = rollUpByLocation(ungroupedItems, locationIds, inventoryMap);
      if (ungrouped.items.length > 0) {
        result.push({ id: 0, code: "UNGROUPED", name: "Ungrouped Items", ...ungrouped });
      }

      // Calculate grand totals per location
      const initializeGrandTotals = () => {
        const grandTotals: Record<number, { quantity: number; rate: number; value: number }> = {};
        for (const locId of locationIds) {
          grandTotals[locId] = { quantity: 0, rate: 0, value: 0 };
        }

        for (const group of result) {
          for (const locId of locationIds) {
            grandTotals[locId].quantity += group.locationData[locId]?.quantity || 0;
            grandTotals[locId].value += group.locationData[locId]?.value || 0;
          }
        }

        // Calculate average rate for grand totals
        for (const locId of locationIds) {
          if (grandTotals[locId].quantity > 0) {
            grandTotals[locId].rate = grandTotals[locId].value / grandTotals[locId].quantity;
          }
        }
        return grandTotals;
      };
      const grandTotals = initializeGrandTotals();

      res.json({
        stockGroups: result,
        grandTotals,
        asOfDate,
      });
    } catch (error: unknown) {
      logger.error("Location summary error:", { error: error });
      sendHttpError(res, error);
    }
  });
}
