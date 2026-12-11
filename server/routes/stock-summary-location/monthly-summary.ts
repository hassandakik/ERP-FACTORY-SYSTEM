/**
 * stockSummaryLocationRoutes: LocationMonthlySummary endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { eq, and } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import {
  buildInventoryValuationReconciliation,
  inventorySnapshotFromStoredValues,
} from "../../services/inventory/inventoryValuationSnapshot";
import { calculateHistoricalLocationInventory } from "../helpers/_helpers";
import type Decimal from "decimal.js";
import { MoneyDecimal, sumMoney, toMoney } from "../../lib/money";
import { inventory } from "@shared/schema";
import { initLocationMonthlyBuckets } from "./initLocationMonthlyBuckets";
import { accumulateLocationMonthlyMovements } from "./accumulateLocationMonthlyMovements";

export function registerLocationMonthlySummaryRoutes(app: Express) {
  // Location Stock Item Monthly Summary - Get aggregated monthly data for a stock item at a specific location
  app.get("/api/locations/:locationId/stock-items/:stockItemId/monthly-summary", requireAuth, async (req, res) => {
    try {
      const locationMonthlyBucketsResult = await initLocationMonthlyBuckets(req, res);
      if (locationMonthlyBucketsResult.done) return locationMonthlyBucketsResult.value;
      const { locationId, stockItemId, year, companyId, stockItem, location, monthNames, ZERO } =
        locationMonthlyBucketsResult;
      const locationMonthlyMovementsResult = await accumulateLocationMonthlyMovements({
        ZERO,
        stockItemId,
        companyId,
        year,
        locationId,
      });
      const { monthBuckets } = locationMonthlyMovementsResult;

      // Live inventory is the current snapshot source of truth. Use stored
      // total_value as the authoritative asset amount; average_rate is rounded
      // cost memory and must never be multiplied back into a replacement value.
      const currentInventoryResult = await db
        .select({
          quantity: inventory.quantity,
          averageRate: inventory.averageRate,
          totalValue: inventory.totalValue,
        })
        .from(inventory)
        .where(
          and(
            eq(inventory.companyId, companyId),
            eq(inventory.stockItemId, stockItemId),
            eq(inventory.locationId, locationId)
          )
        )
        .limit(1);

      const liveInventory = currentInventoryResult[0]
        ? inventorySnapshotFromStoredValues(
            currentInventoryResult[0].quantity,
            currentInventoryResult[0].totalValue,
            currentInventoryResult[0].averageRate
          )
        : inventorySnapshotFromStoredValues(0, 0, 0);
      const actualQty = liveInventory.quantity;
      const actualValue = liveInventory.totalValue;
      const actualRate = liveInventory.rate;

      // Calculate total movements for the year from vouchers
      const buckets = Object.values(monthBuckets);
      const totalYearInQty = sumMoney(buckets.map((b) => b.inQty));
      const totalYearInVal = sumMoney(buckets.map((b) => b.inVal));
      const totalYearOutQty = sumMoney(buckets.map((b) => b.outQty));
      const totalYearOutVal = sumMoney(buckets.map((b) => b.outVal));
      const totalYearSoldQty = sumMoney(buckets.map((b) => b.soldQty));
      const totalYearSoldVal = sumMoney(buckets.map((b) => b.soldVal));

      const currentDate = new Date();
      const currentYear = currentDate.getFullYear();

      // Derive the opening balance for Jan 1 of `year` by reconstructing the historical
      // balance backward from current live inventory (same source-of-truth approach used
      // by Location Inventory "as of" reports), rather than either (a) subtracting this
      // route's own voucher-derived net movements from actualQty — which silently drifts
      // whenever a transaction type is captured inconsistently between the two — or
      // (b) hardcoding 0 for past years, which is simply wrong whenever the item had any
      // stock at that point.
      const historicalAsOfPriorYearEnd = await calculateHistoricalLocationInventory(
        locationId,
        companyId,
        `${year - 1}-12-31`
      );
      const historicalRow = historicalAsOfPriorYearEnd.find((r) => r.stockItemId === stockItemId);
      const derivedOpeningQty = toMoney(historicalRow?.quantity);
      const derivedOpeningVal = toMoney(historicalRow?.totalValue);

      // Calculate running closing balance starting from derived opening
      let runningQty = derivedOpeningQty;
      let runningVal = derivedOpeningVal;

      const rate = (val: Decimal, qty: Decimal) => (qty.greaterThan(0) ? val.dividedBy(qty).toNumber() : 0);
      // Three-decimal quantities, halves toward +infinity as Math.round rounded them.
      const qty3 = (qty: Decimal) => qty.toDecimalPlaces(3, MoneyDecimal.ROUND_HALF_CEIL);

      const monthlyData: Array<{
        month: number;
        monthName: string;
        openingQty: number;
        openingValue: number;
        openingRate: number;
        inwardQty: number;
        inwardValue: number;
        inwardRate: number;
        outwardQty: number;
        outwardValue: number;
        outwardRate: number;
        soldQty: number;
        soldValue: number;
        soldRate: number;
        closingQty: number;
        closingValue: number;
        closingRate: number;
      }> = [];

      for (let m = 1; m <= 12; m++) {
        const bucket = monthBuckets[m];
        const openingQty = runningQty;
        const openingVal = runningVal;
        runningQty = runningQty.plus(bucket.inQty).minus(bucket.outQty);
        runningVal = runningVal.plus(bucket.inVal).minus(bucket.outVal);
        const closingQty = qty3(runningQty);
        const closingVal = runningVal;

        monthlyData.push({
          month: m,
          monthName: monthNames[m - 1],
          openingQty: qty3(openingQty).toNumber(),
          openingValue: openingVal.toNumber(),
          openingRate: rate(openingVal, openingQty),
          inwardQty: bucket.inQty.toNumber(),
          inwardValue: bucket.inVal.toNumber(),
          inwardRate: rate(bucket.inVal, bucket.inQty),
          outwardQty: bucket.outQty.toNumber(),
          outwardValue: bucket.outVal.toNumber(),
          outwardRate: rate(bucket.outVal, bucket.outQty),
          soldQty: bucket.soldQty.toNumber(),
          soldValue: bucket.soldVal.toNumber(),
          soldRate: rate(bucket.soldVal, bucket.soldQty),
          closingQty: closingQty.toNumber(),
          closingValue: closingVal.toNumber(),
          closingRate: rate(closingVal, closingQty),
        });
      }

      // Never mutate a calendar month with today's inventory. For a current-year
      // report, compare the derived current-month closing with the live snapshot
      // and expose any drift explicitly so it can be audited without corrupting
      // future months such as December.
      const reconciliation =
        year === currentYear
          ? (() => {
              const asOfMonth = currentDate.getMonth() + 1;
              const derivedCurrentMonth = monthlyData[asOfMonth - 1];
              return buildInventoryValuationReconciliation(
                asOfMonth,
                liveInventory,
                inventorySnapshotFromStoredValues(
                  derivedCurrentMonth.closingQty,
                  derivedCurrentMonth.closingValue,
                  derivedCurrentMonth.closingRate
                )
              );
            })()
          : null;

      const grandTotal = {
        openingQty: qty3(derivedOpeningQty).toNumber(),
        openingValue: derivedOpeningVal.toNumber(),
        openingRate: rate(derivedOpeningVal, derivedOpeningQty),
        inwardQty: totalYearInQty.toNumber(),
        inwardValue: totalYearInVal.toNumber(),
        inwardRate: rate(totalYearInVal, totalYearInQty),
        outwardQty: totalYearOutQty.toNumber(),
        outwardValue: totalYearOutVal.toNumber(),
        outwardRate: rate(totalYearOutVal, totalYearOutQty),
        soldQty: totalYearSoldQty.toNumber(),
        soldValue: totalYearSoldVal.toNumber(),
        soldRate: rate(totalYearSoldVal, totalYearSoldQty),
        closingQty: year === currentYear ? Math.round(actualQty * 1000) / 1000 : qty3(runningQty).toNumber(),
        closingValue: year === currentYear ? actualValue : runningVal.toNumber(),
        closingRate: year === currentYear ? actualRate : rate(runningVal, runningQty),
      };

      res.json({
        stockItem,
        location,
        year,
        monthlyData,
        grandTotal,
        reconciliation,
      });
    } catch (error: unknown) {
      logger.error("Location stock item monthly summary error:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
