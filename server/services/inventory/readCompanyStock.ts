import { and, asc, eq, gt, inArray, isNull } from "drizzle-orm";
import { inventory, locations, stockGroups, stockItems } from "@shared/schema";
import { db } from "../../db";

const PAGE_SIZE = 2000;

// The request boundary has already authorized targetCompanyId as a secondary tenant.
// Restrict all joins independently and never select rates, costs or financial totals.
export async function readCompanyStock(companyId: number, after: number, allowed?: number[]) {
  const scope = and(
    eq(locations.companyId, companyId),
    isNull(locations.deletedAt),
    allowed ? inArray(locations.id, allowed) : undefined
  );
  const columns = after
    ? []
    : await db
        .select({ id: locations.id, name: locations.name })
        .from(locations)
        .where(scope)
        .orderBy(asc(locations.name), asc(locations.id));
  const rows = await db
    .select({
      id: inventory.id,
      locationId: inventory.locationId,
      itemId: stockItems.id,
      code: stockItems.code,
      name: stockItems.name,
      unit: stockItems.uom,
      stockGroupName: stockGroups.name,
      quantity: inventory.quantity,
    })
    .from(inventory)
    .innerJoin(locations, eq(locations.id, inventory.locationId))
    .innerJoin(stockItems, eq(stockItems.id, inventory.stockItemId))
    .leftJoin(stockGroups, and(eq(stockGroups.id, stockItems.stockGroupId), eq(stockGroups.companyId, companyId)))
    .where(
      and(
        scope,
        eq(inventory.companyId, companyId),
        eq(stockItems.companyId, companyId),
        isNull(stockItems.deletedAt),
        gt(inventory.id, after)
      )
    )
    .orderBy(asc(inventory.id))
    .limit(PAGE_SIZE + 1);
  const next = rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1].id : null;
  return { companyId, columns, rows: rows.slice(0, PAGE_SIZE), next };
}
