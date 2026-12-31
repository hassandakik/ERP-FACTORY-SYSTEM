/**
 * inventoryMovementRoutes: InventoryMovementReport endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { requireAuth } from "../../auth";
import { buildMovementDrill } from "./buildMovementDrill";

import { dayBefore, fetchStockMovements } from "./_helpers";
import { registerInventoryMovementSummaryRoutes } from "./registerInventoryMovementSummaryRoutes";
import {
  inventoryMovementLimiter,
  getInventoryMovementBalanceAsOf,
} from "../../services/inventory-movement/inventoryMovementSummaryData";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

function resolveDrillDates({
  year,
  month,
  startDate,
  endDate,
}: {
  year: number;
  month: number;
  startDate: unknown;
  endDate: unknown;
}) {
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (
    [startDate, endDate].some((value) => value !== undefined && (typeof value !== "string" || !datePattern.test(value)))
  ) {
    return null;
  }

  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  const mStart = typeof startDate === "string" && startDate > monthStart ? startDate : monthStart;
  const mEnd = typeof endDate === "string" && endDate < monthEnd ? endDate : monthEnd;
  if (mStart > mEnd) return null;

  return { mStart, mEnd };
}

export function registerInventoryMovementReportRoutes(app: Express) {
  registerInventoryMovementSummaryRoutes(app);

  // GET /api/inventory/movement/drill — transaction-level drill for one month
  app.get("/api/inventory/movement/drill", requireAuth, inventoryMovementLimiter, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const {
        stockItemId: stockItemIdRaw,
        locationId: locationIdRaw,
        year: yearRaw,
        month: monthRaw,
        startDate,
        endDate,
      } = req.query;
      if (typeof stockItemIdRaw !== "string" || typeof yearRaw !== "string" || typeof monthRaw !== "string") {
        return res.status(400).json({ message: "stockItemId, year, month must be single integer values" });
      }
      if (locationIdRaw !== undefined && typeof locationIdRaw !== "string") {
        return res.status(400).json({ message: "locationId must be a single positive integer" });
      }

      const stockItemId = Number.parseInt(stockItemIdRaw, 10);
      const year = Number.parseInt(yearRaw, 10);
      const month = Number.parseInt(monthRaw, 10);
      if (!Number.isSafeInteger(stockItemId) || stockItemId <= 0) {
        return res.status(400).json({ message: "stockItemId must be a single positive integer" });
      }
      if (!Number.isSafeInteger(year) || year < 2000 || year > 9999) {
        return res.status(400).json({ message: "year must be a valid four-digit year" });
      }
      if (!Number.isSafeInteger(month) || month < 1 || month > 12) {
        return res.status(400).json({ message: "month must be between 1 and 12" });
      }

      let locationId: number | null = null;
      if (locationIdRaw) {
        const parsedLocationId = Number.parseInt(locationIdRaw, 10);
        if (!Number.isSafeInteger(parsedLocationId) || parsedLocationId <= 0) {
          return res.status(400).json({ message: "locationId must be a single positive integer" });
        }
        locationId = parsedLocationId;
      }

      const bounds = resolveDrillDates({ year, month, startDate, endDate });
      if (!bounds) return res.status(400).json({ message: "Invalid inventory movement date range" });
      const { mStart, mEnd } = bounds;
      const today = await companyBusinessDate(companyId);

      const openingBalance = await getInventoryMovementBalanceAsOf(
        companyId,
        stockItemId,
        locationId,
        dayBefore(mStart),
        today
      );
      const monthMovements = await fetchStockMovements(companyId, stockItemId, locationId, mStart, mEnd);

      res.json(buildMovementDrill(openingBalance, mStart, monthMovements));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
