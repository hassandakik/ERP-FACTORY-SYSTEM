// Extracted from ./movement.ts
import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { requireAuth } from "../../auth";
import { plusMoney, toMoney } from "../../lib/money";
import { fetchStockMovements, type StockMovementTx } from "./_helpers";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import {
  inventoryMovementLimiter,
  initializePeriods,
  getInventoryMovementBalanceAsOf,
  accumulatePeriodMovements,
  sumField,
  movementDelta,
  net,
  stockCostRate,
} from "../../services/inventory-movement/inventoryMovementSummaryData";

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
      const today = await companyBusinessDate(companyId);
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
