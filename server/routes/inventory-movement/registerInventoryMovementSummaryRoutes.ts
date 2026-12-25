// Extracted from ./movement.ts
import { utcToday } from "../../lib/dateUtils";
import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import { sendHttpError } from "../../lib/httpHandlers";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { inventory, locations } from "@shared/schema";
import { plusMoney, toMoney } from "../../lib/money";
import { MONTH_NAMES_INV, fetchStockMovements, type StockMovementTx } from "./_helpers";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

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

function sumField(
  movements: StockMovementTx[],
  field: keyof Pick<StockMovementTx, "inwardQty" | "inwardValue" | "outwardQty" | "outwardValue">
): number {
  return movements.reduce(
    (total, movement) => plusMoney(total, field === "outwardValue" ? stockOutDisplayValue(movement) : movement[field]),
    0
  );
}

function movementDelta(movements: StockMovementTx[]): InventoryBalance {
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

export function registerInventoryMovementSummaryRoutes(app: Express) {
  // GET /api/inventory/movement — monthly summary
  app.get("/api/inventory/movement", requireAuth, inventoryMovementLimiter, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const checkStockItemInput = () => {
        const {
          stockItemId: stockItemIdRaw,
          locationId: locationIdRaw,
          startDate: startDateRaw,
          endDate: endDateRaw,
        } = req.query;

        if (typeof stockItemIdRaw !== "string") {
          return { value: res.status(400).json({ message: "stockItemId must be a single positive integer" }) };
        }
        if (locationIdRaw !== undefined && typeof locationIdRaw !== "string") {
          return { value: res.status(400).json({ message: "locationId must be a single positive integer" }) };
        }
        if (startDateRaw !== undefined && typeof startDateRaw !== "string") {
          return { value: res.status(400).json({ message: "startDate must be a single YYYY-MM-DD value" }) };
        }
        if (endDateRaw !== undefined && typeof endDateRaw !== "string") {
          return { value: res.status(400).json({ message: "endDate must be a single YYYY-MM-DD value" }) };
        }
        return { query: { stockItemIdRaw, locationIdRaw, startDateRaw, endDateRaw } };
      };
      const checkStockItemInputResult = checkStockItemInput();
      if ("value" in checkStockItemInputResult) return checkStockItemInputResult.value;
      const { stockItemIdRaw, locationIdRaw, startDateRaw, endDateRaw } = checkStockItemInputResult.query;

      const stockItemId = Number.parseInt(stockItemIdRaw, 10);
      if (!Number.isSafeInteger(stockItemId) || stockItemId <= 0) {
        return res.status(400).json({ message: "stockItemId must be a single positive integer" });
      }

      let locationId: number | null = null;
      if (locationIdRaw) {
        const parsedLocationId = Number.parseInt(locationIdRaw, 10);
        if (!Number.isSafeInteger(parsedLocationId) || parsedLocationId <= 0) {
          return res.status(400).json({ message: "locationId must be a single positive integer" });
        }
        locationId = parsedLocationId;
      }

      // When no dates supplied (All Time preset), span from a safe epoch to today.
      const today = utcToday();
      const sd = startDateRaw || "2000-01-01";
      const ed = endDateRaw || today;
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      if (!datePattern.test(sd) || !datePattern.test(ed) || sd > ed) {
        return res.status(400).json({ message: "Invalid inventory movement date range" });
      }

      const periodMovements = await fetchStockMovements(companyId, stockItemId, locationId, sd, ed);
      periodMovements.sort((a, b) => a.date.localeCompare(b.date));

      // Build list of months in the range. The date format is already validated above,
      // so split the scalar strings instead of using String/Array-ambiguous slice calls.
      const [startYearPart, startMonthPart] = sd.split("-");
      const [endYearPart, endMonthPart] = ed.split("-");
      const startY = Number.parseInt(startYearPart, 10),
        startM = Number.parseInt(startMonthPart, 10);
      const endY = Number.parseInt(endYearPart, 10),
        endM = Number.parseInt(endMonthPart, 10);
      const months: { year: number; month: number; monthName: string }[] = [];
      initializePeriods(startY, startM, endY, endM, months);

      const endBalance = await getInventoryMovementBalanceAsOf(companyId, stockItemId, locationId, ed, today);
      let runQty = endBalance.quantity;
      let runValue = endBalance.totalValue;
      const byMonth = new Map<string, StockMovementTx[]>();
      accumulatePeriodMovements(periodMovements, byMonth);

      const monthlySummary = [...months]
        .reverse()
        .map(({ year, month, monthName }) => {
          const mTx = byMonth.get(`${year}-${String(month).padStart(2, "0")}`) ?? [];
          const inQty = sumField(mTx, "inwardQty");
          const inVal = sumField(mTx, "inwardValue");
          const outQty = sumField(mTx, "outwardQty");
          const outVal = sumField(mTx, "outwardValue");
          const sales = mTx.filter((movement) => movement.saleValue !== undefined);
          const soldQty = sumField(sales, "outwardQty");
          const soldValue = sumField(sales, "outwardValue");
          const closeQty = runQty;
          const closeValue = runValue;
          const delta = movementDelta(mTx);
          runQty = net(closeQty, 0, delta.quantity);
          runValue = net(closeValue, 0, delta.totalValue);

          return {
            year,
            month,
            monthName,
            openingQty: runQty,
            openingRate: stockCostRate(runQty, runValue),
            openingValue: runValue,
            inwardQty: inQty,
            inwardRate: stockCostRate(inQty, inVal),
            inwardValue: inVal,
            outwardQty: outQty,
            outwardRate: outQty > 0 ? toMoney(outVal).div(outQty).toNumber() : 0,
            outwardValue: outVal,
            soldQty,
            soldValue,
            closingQty: closeQty,
            closingRate: stockCostRate(closeQty, closeValue),
            closingValue: closeValue,
          };
        })
        .reverse();

      const gt = {
        inwardQty: monthlySummary.reduce((s, month) => plusMoney(s, month.inwardQty), 0),
        inwardValue: monthlySummary.reduce((s, month) => plusMoney(s, month.inwardValue), 0),
        outwardQty: monthlySummary.reduce((s, month) => plusMoney(s, month.outwardQty), 0),
        outwardValue: monthlySummary.reduce((s, month) => plusMoney(s, month.outwardValue), 0),
        soldQty: monthlySummary.reduce((sum, month) => plusMoney(sum, month.soldQty), 0),
        soldValue: monthlySummary.reduce((sum, month) => plusMoney(sum, month.soldValue), 0),
        closingQty: endBalance.quantity,
        closingValue: endBalance.totalValue,
      };

      res.json({ months: monthlySummary, grandTotal: gt });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}

function initializePeriods(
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

function accumulatePeriodMovements(periodMovements: StockMovementTx[], byMonth: Map<string, StockMovementTx[]>) {
  for (const movement of periodMovements) {
    const month = movement.date.slice(0, 7);
    const bucket = byMonth.get(month) ?? [];
    bucket.push(movement);
    byMonth.set(month, bucket);
  }
}
