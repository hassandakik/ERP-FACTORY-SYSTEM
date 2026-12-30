import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { companies, inventory, locations, stockGroups, stockItems } from "@shared/schema";
import { db } from "../../db";
import { financialErpStockRowValue } from "@shared/financialErpStockValue";
import { factoryBaleMirrorStockItemIds } from "../accounting/perpetualInventory/factoryValuation";

const PAGE_SIZE = 2000;

// The request boundary has already authorized targetCompanyId as a secondary tenant.
// Restrict all joins independently. Select financial fields only after both company grants pass.
export async function readCompanyStock(companyId: number, after: number, allowed?: number[], canViewCosts = false) {
  const [company] = canViewCosts
    ? await db.select({ currency: companies.baseCurrency }).from(companies).where(eq(companies.id, companyId)).limit(1)
    : [];
  const costCurrency = company?.currency?.trim().toUpperCase() || null;
  canViewCosts = canViewCosts && !!costCurrency;
  const scope = and(
    eq(locations.companyId, companyId),
    isNull(locations.deletedAt),
    allowed ? inArray(locations.id, allowed) : undefined,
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
      totalValue: canViewCosts ? inventory.totalValue : sql<string | null>`NULL::numeric`,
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
        gt(inventory.id, after),
      ),
    )
    .orderBy(asc(inventory.id))
    .limit(PAGE_SIZE + 1);
  const next = rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1].id : null;
  const mirrors = canViewCosts ? await factoryBaleMirrorStockItemIds(db, companyId) : null;
  return {
    companyId,
    columns,
    canViewCosts,
    costCurrency,
    next,
    rows: rows.slice(0, PAGE_SIZE).map(({ totalValue, ...row }) => ({
      ...row,
      totalValue: canViewCosts
        ? financialErpStockRowValue(row.quantity, totalValue, mirrors?.has(row.itemId)).toString()
        : null,
    })),
  };
}
