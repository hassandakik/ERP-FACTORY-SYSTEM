// Extracted from ./financialSalesRoutes.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../lib/httpHandlers";
import { eq, and, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { loadRetailLocationSales, loadRetailSalesTransactions } from "./stats/retailSalesReportSource";
import { storage } from "../storage";
import { FiscalPeriodCloseError } from "../storage/accounting/fiscal-periods";
import { logAudit } from "./helpers/_helpers";
import { requireAuth, requireNonPOS, checkPOSLocation } from "../auth";
import { locations, salesItems, vouchers } from "@shared/schema";
import { sumMoney, toMoney } from "../lib/money";
import {
  addLocationUsdSales,
  emptyLocationDisplaySales,
  loadFinancialSalesLocationNativeTotals,
} from "../services/pos/financialSalesLocationNativeTotals";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../lib/validateRequest";
import { signedSaleVoucherAmounts } from "../services/pos/edit/closedPosSaleTotals";
import { handleFiscalPeriodClosures } from "./sales/fiscalPeriodRouteHelpers";
import { apiError } from "@shared/i18n/serverMessages";
import { getSessionUserId } from "../lib/requestContext";

const reopenFiscalPeriodInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ reason: z.string().nullable().optional() }).optional(),
} satisfies RequestSchemas;

export function registerFiscalReopenAndSalesRoutes(app: Express) {
  // Reopen the latest closed fiscal period (Admin). Soft-deletes the closing
  // journal, restores the opening balances the close zeroed and lifts the lock
  // back to the previous close. A reason is required and audited.
  app.post("/api/fiscal-period/:id/reopen", requireAuth, validateRequest(reopenFiscalPeriodInput), async (req, res) => {
    try {
      const userRole = req.session.currentRole;
      if (!hasRolePermission(userRole, "system.admin")) {
        return res.status(403).json({ message: "Only Admins can reopen fiscal periods" });
      }
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const closureId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(closureId) || closureId <= 0) {
        return res.status(400).json({ message: "Invalid fiscal period closure ID" });
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
      if (!reason) return res.status(400).json({ message: "A reason is required to reopen a fiscal period" });

      // Phase 21 (B): the reopen audit is written on the reopen's transaction.
      const closure = await storage.reopenFiscalPeriod(companyId, closureId, async (tx, reopened) => {
        await logAudit(
          {
            userId: getSessionUserId(req),
            username: req.session.username || "unknown",
            companyId,
            action: "reverse",
            tableName: "fiscal_period_closures",
            recordId: reopened.id,
            recordIdentifier: `${reopened.periodStartDate}..${reopened.periodEndDate}`,
            changes: {
              status: { old: "CLOSED", new: "REOPENED" },
              closingVoucherId: { old: reopened.closingVoucherId, new: null },
              reason: { old: undefined, new: reason },
            },
          },
          tx
        );
      });
      res.json({ reopened: true, periodStartDate: closure.periodStartDate, periodEndDate: closure.periodEndDate });
    } catch (error: unknown) {
      const status = error instanceof FiscalPeriodCloseError ? error.status : errorStatus(error);
      res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  // Get fiscal period closures for current company
  app.get("/api/fiscal-period/closures", requireAuth, async (req, res) => handleFiscalPeriodClosures(req, res));

  // Get POS sales grouped by location with optional date filtering
  app.get("/api/financial/sales", requireAuth, requireNonPOS, async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      const { startDate, endDate } = req.query;

      // Build query conditions (applied to vouchers via join)
      const conditions = [
        eq(vouchers.companyId, req.session.currentCompanyId),
        eq(vouchers.voucherType, "Sales"),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
      ];

      if (startDate) {
        conditions.push(sql`${vouchers.voucherDate} >= ${startDate}`);
      }

      if (endDate) {
        conditions.push(sql`${vouchers.voucherDate} <= ${endDate}`);
      }

      // Aggregate from salesItems (same source as payroll sales-summary)
      // Groups by location + isCreditSale so credit sales stay separate
      const rows = await db
        .select({
          locationId: vouchers.locationId,
          locationName: locations.name,
          locationCode: locations.code,
          isCreditSale: vouchers.isCreditSale,
          totalQuantity: sql<string>`COALESCE(SUM(${salesItems.quantity}), 0)`,
          totalSales: sql<string>`COALESCE(SUM(${salesItems.totalSales}), 0)`,
          totalTransactions: sql<string>`COUNT(DISTINCT ${vouchers.id})`,
        })
        .from(salesItems)
        .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
        .leftJoin(locations, eq(vouchers.locationId, locations.id))
        .where(and(...conditions))
        .groupBy(vouchers.locationId, locations.name, locations.code, vouchers.isCreditSale);

      const retailRows = await loadRetailLocationSales(req.session.currentCompanyId, { startDate, endDate });
      const salesByLocation = summarizeLocationSales([...rows, ...retailRows]);
      const displayByLocation = await loadFinancialSalesLocationNativeTotals(conditions);
      appendRetailViewingTotals(displayByLocation, retailRows);
      res.json(
        Array.from(salesByLocation.values()).map((row) => {
          const display = displayByLocation.get(row.locationId);
          return display ? { ...row, ...display } : row;
        })
      );
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Get detailed sales info for a specific location
  app.get("/api/financial/sales/:locationId/details", requireAuth, checkPOSLocation, async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      const locationId = parseInt(req.params.locationId);
      if (isNaN(locationId)) {
        return res.status(400).json(apiError("INVALID_LOCATION_ID"));
      }

      const { startDate, endDate } = req.query;

      // Build query conditions
      const conditions = [
        eq(vouchers.companyId, req.session.currentCompanyId),
        eq(vouchers.voucherType, "Sales"),
        eq(vouchers.locationId, locationId),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, false),
      ];

      if (startDate) {
        conditions.push(sql`${vouchers.voucherDate} >= ${startDate}`);
      }

      if (endDate) {
        conditions.push(sql`${vouchers.voucherDate} <= ${endDate}`);
      }

      // Get all sales vouchers for this location
      const salesVouchers = await db
        .select()
        .from(vouchers)
        .where(and(...conditions));

      // Quantity counts transactions (one per voucher); items sold per voucher
      // would need the inventory updates behind it.
      const retailTransactions = await loadRetailSalesTransactions(req.session.currentCompanyId, {
        startDate,
        endDate,
        locationId,
      });
      const totalQuantity =
        salesVouchers.length + retailTransactions.reduce((sum, row) => sum + Number(row.totalQuantity), 0);
      const totalAmount = sumMoney([
        ...(await signedSaleVoucherAmounts(salesVouchers)),
        ...retailTransactions.map((row) => String(row.totalAmount)),
      ]).toNumber();

      res.json({
        locationId,
        totalQuantity,
        totalAmount,
        totalTransactions: salesVouchers.length + retailTransactions.length,
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

const CREDIT_SALES_ID = -1;
type LocationSalesRow = {
  locationId: number | null;
  locationName: string | null;
  locationCode: string | null;
  isCreditSale: boolean | null;
  totalSales: string;
  totalQuantity: string;
  totalTransactions: string;
};
type LocationSummary = {
  locationId: number;
  locationName: string;
  locationCode: string;
  totalSales: number;
  totalTransactions: number;
  totalQuantity: number;
  isCreditSale: boolean;
};

function summarizeLocationSales(rows: LocationSalesRow[]) {
  const salesByLocation = new Map<number, LocationSummary>();
  for (const row of rows) {
    const id = row.isCreditSale ? CREDIT_SALES_ID : row.locationId;
    if (!id) continue;
    const qty = toMoney(row.totalQuantity).toNumber();
    const amount = toMoney(row.totalSales).toNumber();
    const txns = parseInt(row.totalTransactions as string);
    const existing = salesByLocation.get(id);
    if (existing) {
      existing.totalSales = toMoney(existing.totalSales).plus(amount).toNumber();
      existing.totalTransactions += txns;
      existing.totalQuantity = toMoney(existing.totalQuantity).plus(qty).toNumber();
    } else {
      salesByLocation.set(id, {
        locationId: id,
        locationName: row.isCreditSale ? "Credit Sales" : row.locationName || "Unknown",
        locationCode: row.isCreditSale ? "CREDIT" : row.locationCode || "",
        totalSales: amount,
        totalTransactions: txns,
        totalQuantity: qty,
        isCreditSale: Boolean(row.isCreditSale),
      });
    }
  }
  return salesByLocation;
}

function appendRetailViewingTotals(
  displayByLocation: Awaited<ReturnType<typeof loadFinancialSalesLocationNativeTotals>>,
  retailRows: Awaited<ReturnType<typeof loadRetailLocationSales>>
) {
  for (const row of retailRows) {
    const id = row.isCreditSale ? CREDIT_SALES_ID : row.locationId;
    if (!id) continue;
    const group = displayByLocation.get(id) ?? emptyLocationDisplaySales();
    for (const amount of row.usdSaleAmounts ?? [row.totalSales]) addLocationUsdSales(group, amount);
    displayByLocation.set(id, group);
  }
}
