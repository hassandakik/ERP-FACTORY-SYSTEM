import { and, asc, eq, sql } from "drizzle-orm";
import { inventory, locations, stockCategories, stockGroups, stockItems } from "@shared/schema";
import { db } from "../../db";
import { buildInventoryConditions } from "../../routes/inventory/inventoryQueryService";
import type { InventoryListFilters } from "../../routes/inventory/inventoryRequestContext";

export const OFFLINE_INVENTORY_PAGES_BASIS = "offline-inventory-pages-v1";
const MAX_ROWS = 5_000;

export async function readOfflineInventoryPages(companyId: number, filters: InventoryListFilters) {
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || filters.profile) {
    throw new Error("OFFLINE_INVENTORY_SCOPE_INVALID");
  }
  const pageSize = Math.min(100, Math.max(1, filters.pageSize));
  return db.transaction(
    async (tx) => {
      const revisionResult = await tx.execute<{ revision: string }>(
        sql`SELECT txid_current_snapshot()::text AS revision`
      );
      const revision = String(revisionResult.rows[0]?.revision ?? "");
      if (!revision) throw new Error("OFFLINE_INVENTORY_REVISION_MISSING");
      const rows = await tx
        .select({
          inventoryId: inventory.id,
          locationId: inventory.locationId,
          locationName: locations.name,
          stockItemId: inventory.stockItemId,
          stockItemCode: stockItems.code,
          stockItemName: stockItems.name,
          stockItemUom: stockItems.uom,
          quantity: inventory.quantity,
          stockGroupId: stockItems.stockGroupId,
          stockGroupName: sql<string>`COALESCE(${stockGroups.name}, '')`,
          categoryName: stockCategories.name,
        })
        .from(inventory)
        .leftJoin(stockItems, eq(inventory.stockItemId, stockItems.id))
        .leftJoin(stockGroups, eq(stockItems.stockGroupId, stockGroups.id))
        .leftJoin(
          stockCategories,
          and(eq(stockItems.categoryId, stockCategories.id), eq(stockCategories.companyId, companyId))
        )
        .innerJoin(locations, eq(inventory.locationId, locations.id))
        .where(buildInventoryConditions(companyId, filters))
        .orderBy(asc(stockItems.code), asc(locations.name), asc(inventory.id))
        .limit(MAX_ROWS + 1);
      if (rows.length > MAX_ROWS) throw new Error("OFFLINE_INVENTORY_SCOPE_TOO_LARGE");
      const totalPages = Math.ceil(rows.length / pageSize);
      const pages = Array.from({ length: Math.max(1, totalPages) }, (_, index) => ({
        page: index + 1,
        pageSize,
        total: rows.length,
        totalPages,
        revision,
        data: rows.slice(index * pageSize, (index + 1) * pageSize),
      }));
      return {
        basisVersion: OFFLINE_INVENTORY_PAGES_BASIS,
        companyId,
        capturedAt: new Date().toISOString(),
        revision,
        complete: true as const,
        filters: {
          locationId: filters.locationId ?? null,
          stockGroupId: filters.stockGroupId ?? null,
          search: filters.search ?? null,
          pageSize,
        },
        total: rows.length,
        pages,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}
