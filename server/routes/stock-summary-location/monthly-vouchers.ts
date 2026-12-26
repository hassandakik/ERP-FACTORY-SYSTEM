import type { NextFunction, Request, Response } from "express";
/**
 * stockSummaryLocationRoutes: LocationMonthlyVoucher endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import rateLimit from "express-rate-limit";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS } from "../../auth";
import { apiClientRateLimitKey } from "../../middleware/apiRateLimit";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import {
  resolveStockInSalesLocationIds,
  StockInSalesLocationAccessError,
} from "../../services/reports/stockInSalesLocationAccess";
import { sumMoney } from "../../lib/money";
import { computeLocationMonthOpeningBalance } from "./computeLocationMonthOpeningBalance";
import { collectLocationMonthVoucherRows } from "./collectLocationMonthVoucherRows";
import { collectLocationMonthOffloadRows } from "./collectLocationMonthOffloadRows";
import { replyToPermissionContextError } from "../../lib/permissionContextReply";

/** Each request rebuilds a month of stock history, so one user gets a smaller budget than the global API limit. */
const locationMonthlyVoucherRateLimit = rateLimit({
  windowMs: 60_000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: apiClientRateLimitKey,
  handler: (_req, res) =>
    res.status(429).json({
      message: "Too many requests. Please slow down and try again shortly.",
      code: "API_RATE_LIMITED",
    }),
});

/**
 * Applies the budget inside the route's own handler, after its access checks, so
 * refused requests do not spend it and the registered handler chain is unchanged.
 */
async function limitMonthlyVouchers(req: Request, res: Response, next: NextFunction, reply: () => Promise<unknown>) {
  let pending: Promise<unknown> | undefined;
  await locationMonthlyVoucherRateLimit(req, res, (error?: unknown) => {
    if (error) next(error);
    else pending = reply();
  });
  await pending;
}

export function registerLocationMonthlyVoucherRoutes(app: Express) {
  app.get(
    "/api/offline-reports/location-stock-movements/:locationId/stock-items/:stockItemId/vouchers/:year/:month",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_inventory"),
    requirePageAccess("page_location_inventory"),
    (req, res, next) => limitMonthlyVouchers(req, res, next, () => replyOfflineMonthVouchers(req, res))
  );

  // Location Stock Item Monthly Vouchers - Get detailed transactions for a specific month at a location
  app.get("/api/locations/:locationId/stock-items/:stockItemId/vouchers/:year/:month", requireAuth, (req, res, next) =>
    limitMonthlyVouchers(req, res, next, () => replyMonthVouchers(req, res))
  );
}

async function replyMonthVouchers(req: Request, res: Response) {
  try {
    const body = await buildLocationMonthVoucherBody(req, res);
    if (body) res.json(body);
  } catch (error: unknown) {
    logger.error("Location stock item monthly vouchers error:", { error: error });
    sendHttpError(res, error);
  }
}

async function replyOfflineMonthVouchers(req: Request, res: Response) {
  try {
    const locationId = Number(req.params.locationId);
    const stockItemId = Number(req.params.stockItemId);
    const year = Number(req.params.year);
    const month = Number(req.params.month);
    if (
      !Number.isInteger(locationId) ||
      locationId <= 0 ||
      !Number.isInteger(stockItemId) ||
      stockItemId <= 0 ||
      !Number.isInteger(year) ||
      year < 2000 ||
      year > 2100 ||
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      Object.keys(req.query).length > 0
    )
      return res.status(400).json({ message: "A valid exact item and month scope is required." });
    const context = await getActiveCompanyPermissionContext(req);
    await resolveStockInSalesLocationIds({
      userId: context.userId,
      companyId: context.companyId,
      role: context.role,
      currentLocationId: context.assignedLocationId,
      requestedLocationIds: [locationId],
    });
    const body = await buildLocationMonthVoucherBody(req, res);
    if (!body) return;
    return res.json({
      basisVersion: "offline-location-stock-movements-v1",
      companyId: context.companyId,
      capturedAt: new Date().toISOString(),
      complete: true,
      scope: { locationId, stockItemId, year, month },
      data: minimizeLocationMonthVoucherBody(body),
    });
  } catch (error: unknown) {
    if (replyToPermissionContextError(res, error)) return;
    if (error instanceof StockInSalesLocationAccessError)
      return res.status(error.statusCode).json({ message: error.message });
    logger.error("Offline location stock movements error:", { error });
    return sendHttpError(res, error);
  }
}

async function buildLocationMonthVoucherBody(req: Request, res: Response) {
  const result = await computeLocationMonthOpeningBalance(req, res);
  if (result.done) return null;
  const {
    companyId,
    expectedClosingQty,
    expectedClosingRate,
    expectedClosingValue,
    location,
    locationId,
    month,
    monthEndStr,
    monthStartStr,
    openingHistoryRow,
    stockItem,
    stockItemId,
    transactions,
    year,
  } = result;
  const { noteData } = await collectLocationMonthVoucherRows({
    companyId,
    locationId,
    month,
    stockItemId,
    transactions,
    year,
  });
  const collected = await collectLocationMonthOffloadRows({
    companyId,
    expectedClosingQty,
    expectedClosingRate,
    expectedClosingValue,
    locationId,
    month,
    monthEndStr,
    monthStartStr,
    noteData,
    openingHistoryRow,
    stockItemId,
    transactions,
    year,
  });
  return reconcileLocationMonthClosing({ ...collected, location, month, stockItem, year });
}

function minimizeLocationMonthVoucherBody(body: ReturnType<typeof reconcileLocationMonthClosing>) {
  return {
    stockItem: body.stockItem && {
      id: body.stockItem.id,
      code: body.stockItem.code,
      name: body.stockItem.name,
      uom: body.stockItem.uom,
    },
    location: body.location && { id: body.location.id, code: body.location.code, name: body.location.name },
    year: body.year,
    month: body.month,
    monthName: body.monthName,
    transactions: body.transactions.map((row) => ({
      date: row.date,
      vchType: row.vchType,
      inwardQty: row.inwardQty,
      outwardQty: row.outwardQty,
      closingQty: row.closingQty,
      isOpeningBalance: row.isOpeningBalance,
    })),
    totals: {
      inwardQty: body.totals.inwardQty,
      outwardQty: body.totals.outwardQty,
      closingQty: body.totals.closingQty,
    },
  };
}

function reconcileLocationMonthClosing({
  finalClosingQty,
  finalClosingRate,
  finalClosingValue,
  location,
  month,
  opening,
  stockItem,
  transactionsWithBalance,
  year,
}: Pick<
  Extract<Awaited<ReturnType<typeof computeLocationMonthOpeningBalance>>, { done: false }> &
    Awaited<ReturnType<typeof collectLocationMonthOffloadRows>>,
  | "finalClosingQty"
  | "finalClosingRate"
  | "finalClosingValue"
  | "location"
  | "month"
  | "opening"
  | "stockItem"
  | "transactionsWithBalance"
  | "year"
>) {
  // Update last transaction's closing to match expected closing
  if (transactionsWithBalance.length > 0) {
    const lastTx = transactionsWithBalance[transactionsWithBalance.length - 1];
    lastTx.closingQty = finalClosingQty;
    lastTx.closingRate = finalClosingRate;
    lastTx.closingValue = finalClosingValue;
  }

  const processedTransactions = transactionsWithBalance.filter((t) => !t.isOpeningBalance);
  const totals = {
    inwardQty: sumMoney(processedTransactions.map((t) => t.inwardQty)).toNumber(),
    inwardRate: 0,
    inwardValue: sumMoney(processedTransactions.map((t) => t.inwardValue)).toNumber(),
    outwardQty: sumMoney(processedTransactions.map((t) => t.outwardQty)).toNumber(),
    outwardRate: 0,
    outwardValue: sumMoney(processedTransactions.map((t) => t.outwardValue)).toNumber(),
    closingQty: finalClosingQty,
    closingRate: finalClosingRate,
    closingValue: finalClosingValue,
  };
  totals.inwardRate = totals.inwardQty > 0 ? totals.inwardValue / totals.inwardQty : 0;
  totals.outwardRate = totals.outwardQty > 0 ? totals.outwardValue / totals.outwardQty : 0;

  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  return {
    stockItem,
    location,
    year,
    month,
    monthName: monthNames[month - 1],
    openingBalance: opening,
    transactions: transactionsWithBalance,
    totals,
  };
}
