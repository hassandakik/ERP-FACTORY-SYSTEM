import type { Request, Response } from "express";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { inventory, stockGroups, stockItems } from "@shared/schema";
import { db } from "../../../db";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import {
  serveCompactLocationSummaryProfile,
  numeric,
  addCell,
  finalizeCell,
  emptyCell,
  responseAsOfDate,
  type LocationCell,
  type CompactGroup,
  type CompactItem,
} from "./serveCompactLocationSummaryProfile";

interface SparseInventoryRow {
  groupCode: string;
  groupName: string;
  itemCode: CompactItem["code"];
  itemName: CompactItem["name"];
  uom: CompactItem["uom"];
}

/** The compact group for a row, created on first use with its item index. */
function ensureGroupEntry(input: {
  groups: Map<number, CompactGroup>;
  itemsByGroup: Map<number, Map<number, CompactItem>>;
  groupId: number;
  row: SparseInventoryRow;
}): { group: CompactGroup; groupItems: Map<number, CompactItem> } {
  const { groups, itemsByGroup, groupId, row } = input;
  let group = groups.get(groupId);
  if (!group) {
    group = {
      id: groupId,
      code: row.groupCode || (groupId === 0 ? "UNGROUPED" : ""),
      name: row.groupName || (groupId === 0 ? "Ungrouped Items" : ""),
      locationData: {},
      items: [],
    };
    groups.set(groupId, group);
  }
  let groupItems = itemsByGroup.get(groupId);
  if (!groupItems) {
    groupItems = new Map();
    itemsByGroup.set(groupId, groupItems);
  }
  return { group, groupItems };
}

/** The compact item row for a stock item within its group, created on first use. */
function ensureItemEntry(input: {
  group: CompactGroup;
  groupItems: Map<number, CompactItem>;
  itemId: number;
  row: SparseInventoryRow;
}): CompactItem {
  const { group, groupItems, itemId, row } = input;
  let item = groupItems.get(itemId);
  if (!item) {
    item = {
      id: itemId,
      code: row.itemCode,
      name: row.itemName,
      uom: row.uom,
      locationData: {},
    };
    groupItems.set(itemId, item);
    group.items.push(item);
  }
  return item;
}

function finalizeLocationCells(groups: Map<number, CompactGroup>, grandTotals: Record<number, LocationCell>): void {
  for (const group of groups.values()) {
    for (const locationId of Object.keys(group.locationData)) {
      const id = Number(locationId);
      group.locationData[id] = finalizeCell(group.locationData[id]);
    }
  }
  for (const locationId of Object.keys(grandTotals)) {
    const id = Number(locationId);
    grandTotals[id] = finalizeCell(grandTotals[id]);
  }
}

/**
 * Handles bandwidth-optimized GET /api/location-summary contracts.
 *
 * No profile: backwards-compatible full shape for legacy callers, but generated
 * only from non-zero inventory rows and with sparse location cells. This removes
 * the old Cartesian-style zero cells while keeping every group/item the caller
 * actually needs.
 *
 * `profile=summary`: stock-group totals + grand totals only. The Location
 * Summary page uses this for its first paint, so thousands of item rows are not
 * transferred until a group is expanded.
 *
 * `profile=group&groupId=<id>`: item rows for one expanded stock group only.
 * `groupId=0` represents ungrouped items.
 */
export async function handleLocationSummaryBandwidthProfile(req: Request, res: Response): Promise<boolean> {
  const requestedProfile = typeof req.query.profile === "string" ? req.query.profile : "";
  const profile = requestedProfile === "" ? "full" : requestedProfile;
  if (profile !== "full" && profile !== "summary" && profile !== "group") return false;

  try {
    const compactLocationSummaryProfileResult = await serveCompactLocationSummaryProfile(req, res, profile);
    if (compactLocationSummaryProfileResult.done) return compactLocationSummaryProfileResult.value;
    const { companyId, locationIds } = compactLocationSummaryProfileResult;

    // Legacy full contract, optimized: one joined read of only non-zero inventory
    // and sparse location cells. This keeps Stock Transfer / Smart Transfer
    // callers compatible while removing the large zero-filled payload.
    const rows = await db
      .select({
        groupId: sql<number>`COALESCE(${stockGroups.id}, 0)::int`,
        groupCode: sql<string>`COALESCE(${stockGroups.code}, 'UNGROUPED')`,
        groupName: sql<string>`COALESCE(${stockGroups.name}, 'Ungrouped Items')`,
        itemId: stockItems.id,
        itemCode: stockItems.code,
        itemName: stockItems.name,
        uom: stockItems.uom,
        locationId: inventory.locationId,
        quantity: inventory.quantity,
        averageRate: inventory.averageRate,
        totalValue: inventory.totalValue,
      })
      .from(inventory)
      .innerJoin(
        stockItems,
        and(
          eq(stockItems.id, inventory.stockItemId),
          eq(stockItems.companyId, companyId),
          eq(stockItems.active, true),
          isNull(stockItems.deletedAt)
        )
      )
      .leftJoin(
        stockGroups,
        and(
          eq(stockGroups.id, stockItems.stockGroupId),
          eq(stockGroups.companyId, companyId),
          eq(stockGroups.active, true)
        )
      )
      .where(
        and(
          eq(inventory.companyId, companyId),
          inArray(inventory.locationId, locationIds),
          sql`${inventory.quantity}::numeric <> 0`,
          sql`(${stockItems.stockGroupId} IS NULL OR ${stockGroups.id} IS NOT NULL)`
        )
      )
      .orderBy(
        sql`CASE WHEN ${stockGroups.id} IS NULL THEN 1 ELSE 0 END`,
        stockGroups.name,
        stockItems.name,
        stockItems.id
      );

    const groups = new Map<number, CompactGroup>();
    const itemsByGroup = new Map<number, Map<number, CompactItem>>();
    const grandTotals: Record<number, LocationCell> = {};

    for (const row of rows) {
      const groupId = Number(row.groupId);
      const itemId = Number(row.itemId);
      const locationId = Number(row.locationId);
      const quantity = numeric(row.quantity);
      const rate = numeric(row.averageRate);
      // The stored value (wave 11), not quantity × the rounded rate.
      const value = numeric(row.totalValue);

      const { group, groupItems } = ensureGroupEntry({ groups, itemsByGroup, groupId, row });

      const groupCell = group.locationData[locationId] ?? emptyCell();
      addCell(groupCell, quantity, value);
      group.locationData[locationId] = groupCell;

      const item = ensureItemEntry({ group, groupItems, itemId, row });
      item.locationData[locationId] = { quantity, rate, value };

      const grand = grandTotals[locationId] ?? emptyCell();
      addCell(grand, quantity, value);
      grandTotals[locationId] = grand;
    }

    finalizeLocationCells(groups, grandTotals);

    res.setHeader("X-ERP-Payload-Profile", "location-summary-full-sparse");
    res.json({
      stockGroups: Array.from(groups.values()),
      grandTotals,
      asOfDate: responseAsOfDate(req),
    });
    return true;
  } catch (error: unknown) {
    logger.error("Location summary bandwidth profile error:", { error });
    res.status(500).json({ message: getErrorMessage(error) });
    return true;
  }
}
