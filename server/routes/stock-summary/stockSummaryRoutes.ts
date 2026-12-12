import type { Response } from "express";
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth } from "../../auth";
import { requireErpFinancialReportAccess } from "../../services/security/filterReportReadAccess";
import { registerStockSummaryLocationRoutes } from "../stock-summary-location";
import { registerStockItemMonthlySummaryRoutes } from "./registerStockItemMonthlySummaryRoutes";
import { buildStockItemMonthVoucherRows } from "./buildStockItemMonthVoucherRows";

export function registerStockSummaryRoutes(app: Express) {
  registerStockItemMonthlySummaryRoutes(app);
  registerStockItemMonthlyVoucherRoutes(app);
  mountStockSummaryLocationRoutes(app);

  // Location Summary - Matrix view of all stock groups/items across selected locations
}

function registerStockItemMonthlyVoucherRoutes(app: Express) {
  // Stock Item Monthly Vouchers - Get detailed transactions for a specific month
  app.get("/api/stock-items/:id/vouchers/:year/:month", requireAuth, async (req, res) => {
    try {
      if (!(await requireErpFinancialReportAccess(req, res, "stock", true))) return;
      const stockItemMonthVoucherRowsResult = await buildStockItemMonthVoucherRows(req, res);
      if (stockItemMonthVoucherRowsResult.done) return stockItemMonthVoucherRowsResult.value;
      const { month, opening, stockItem, totals, transactionsWithBalance, year } = stockItemMonthVoucherRowsResult;
      sendStockItemMonthVouchers({ month, opening, stockItem, totals, transactionsWithBalance, year }, res);
    } catch (error: unknown) {
      logger.error("Stock item monthly vouchers error:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
  return {};
}

function mountStockSummaryLocationRoutes(app: Express) {
  registerStockSummaryLocationRoutes(app);
  return {};
}

function sendStockItemMonthVouchers(
  {
    month,
    opening,
    stockItem,
    totals,
    transactionsWithBalance,
    year,
  }: Pick<
    Extract<Awaited<ReturnType<typeof buildStockItemMonthVoucherRows>>, { done: false }>,
    "month" | "opening" | "stockItem" | "totals" | "transactionsWithBalance" | "year"
  >,
  res: Response
) {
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

  res.json({
    stockItem,
    year,
    month,
    monthName: monthNames[month - 1],
    openingBalance: opening,
    transactions: transactionsWithBalance,
    totals,
  });
  return {};
}
