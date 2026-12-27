import { rateLimit } from "express-rate-limit";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../../db";
import { inventory, locations } from "@shared/schema";
import { plusMoney, toMoney } from "../../lib/money";
import { MONTH_NAMES_INV, fetchStockMovements, type StockMovementTx } from "../../routes/inventory-movement/_helpers";

export const inventoryMovementLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

type InventoryBalance = {
  quantity: number;
  totalValue: number;
};

/** `base + plus - minus`, computed exactly so running stock values do not drift. */
export function net(base: number, plus: number, minus: number): number {
  return toMoney(base).plus(toMoney(plus)).minus(toMoney(minus)).toNumber();
}

/** Sales use their posted proceeds; non-sale issues have cost but no sales price. */
export function stockOutDisplayValue(movement: StockMovementTx): number {
  return movement.saleValue ?? movement.outwardValue;
}

export function movementCostDelta(movement: StockMovementTx): number {
  return net(movement.costOnlyDelta ?? 0, movement.inwardValue, movement.outwardValue);
}

export function stockCostRate(quantity: number, totalValue: number): number {
  // Keep genuine signed discrepancies visible without displaying a misleading unit cost.
  return quantity > 0 && totalValue >= 0 ? toMoney(totalValue).div(quantity).toNumber() : 0;
}

export function sumField(
  movements: StockMovementTx[],
  field: keyof Pick<StockMovementTx, "inwardQty" | "inwardValue" | "outwardQty" | "outwardValue">
): number {
  return movements.reduce(
    (total, movement) => plusMoney(total, field === "outwardValue" ? stockOutDisplayValue(movement) : movement[field]),
    0
  );
}

export function movementDelta(movements: StockMovementTx[]): InventoryBalance {
  return movements.reduce(
    (total, movement) => ({
      quantity: net(total.quantity, movement.inwardQty, movement.outwardQty),
      totalValue: plusMoney(total.totalValue, movementCostDelta(movement)),
    }),
    { quantity: 0, totalValue: 0 }
  );
}

/**
 * All Locations must use the live inventory ledger as the authoritative close.
 * Summing stored value (rather than quantity * a rounded rate) preserves the exact
 * asset value, and dividing the summed value by summed quantity gives the true
 * weighted average rate across locations.
 */
async function getLiveInventoryBalance(
  companyId: number,
  stockItemId: number,
  locationId: number | null
): Promise<InventoryBalance> {
  const [row] = await db
    .select({
      quantity: sql<string>`COALESCE(SUM(CAST(${inventory.quantity} AS numeric)), 0)`,
      totalValue: sql<string>`COALESCE(SUM(CAST(${inventory.totalValue} AS numeric)), 0)`,
    })
    .from(inventory)
    .innerJoin(locations, eq(inventory.locationId, locations.id))
    .where(
      and(
        eq(inventory.companyId, companyId),
        eq(inventory.stockItemId, stockItemId),
        eq(locations.companyId, companyId),
        isNull(locations.deletedAt),
        locationId !== null ? eq(inventory.locationId, locationId) : undefined
      )
    );

  return {
    quantity: toMoney(row?.quantity).toNumber(),
    totalValue: toMoney(row?.totalValue).toNumber(),
  };
}

/** Reverse posted movements using the same location scope and cost basis as the live snapshot. */
export async function getInventoryMovementBalanceAsOf(
  companyId: number,
  stockItemId: number,
  locationId: number | null,
  asOfDate: string,
  today: string
): Promise<InventoryBalance> {
  const current = await getLiveInventoryBalance(companyId, stockItemId, locationId);
  if (asOfDate >= today) return current;
  const movements = await fetchStockMovements(companyId, stockItemId, locationId, asOfDate, null);
  const delta = movementDelta(movements.filter((movement) => movement.date > asOfDate));
  return {
    quantity: net(current.quantity, 0, delta.quantity),
    totalValue: net(current.totalValue, 0, delta.totalValue),
  };
}

export function initializePeriods(
  startY: number,
  startM: number,
  endY: number,
  endM: number,
  months: { year: number; month: number; monthName: string }[]
) {
  let y = startY,
    m = startM;
  while (y < endY || (y === endY && m <= endM)) {
    months.push({ year: y, month: m, monthName: MONTH_NAMES_INV[m - 1] });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
}

export function accumulatePeriodMovements(periodMovements: StockMovementTx[], byMonth: Map<string, StockMovementTx[]>) {
  for (const movement of periodMovements) {
    const month = movement.date.slice(0, 7);
    const bucket = byMonth.get(month) ?? [];
    bucket.push(movement);
    byMonth.set(month, bucket);
  }
}
