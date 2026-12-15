/**
 * Fiscal-period & financial-sales routes.
 *
 * Fiscal-period close/closures and financial sales summaries (by location,
 * with per-location details and individual POS transactions). Extracted from
 * fiscalTransferRoutes.ts as a sub-registrar; behaviour is unchanged.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../lib/httpHandlers";
import { eq, and, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { loadRetailSalesTransactions } from "./stats/retailSalesReportSource";
import { storage } from "../storage";
import { FiscalPeriodCloseError } from "../storage/accounting/fiscal-periods";
import { requireAuth, checkPOSLocation } from "../auth";
import { vouchers } from "@shared/schema";
import { loadSalesPaymentEntries, loadSalesVoucherItems } from "./financialSalesTransactionDetails";
import { sumMoney, toMoney } from "../lib/money";
import { withPosZmwNativeTotals } from "../services/pos/posVoucherNativeTotals";
import { registerFiscalReopenAndSalesRoutes } from "./registerFiscalReopenAndSalesRoutes";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../lib/validateRequest";
import { salePaymentSideAmount, signedSaleTotal } from "../services/pos/edit/closedPosSaleTotals";
import { changeManagementPeriodForRequest, retainedEarningsAccountRefusal } from "./sales/fiscalPeriodRouteHelpers";
import { apiError } from "@shared/i18n/serverMessages";
import { getSessionUserId } from "../lib/requestContext";

// The handler keeps its own required-field and date checks and messages.
const closeFiscalPeriodInput = {
  query: emptyQuery,
  body: z.strictObject({
    periodStartDate: z.string().optional(),
    periodEndDate: z.string().optional(),
    retainedEarningsAccountId: z.union([z.number(), z.string()]).nullable().optional(),
    notes: z.string().nullable().optional(),
    managementAction: z.enum(["preview", "lock", "reopen"]).optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    expectedSnapshotHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  }),
} satisfies RequestSchemas;

export function registerFinancialSalesRoutes(app: Express) {
  app.post("/api/fiscal-period/close", requireAuth, validateRequest(closeFiscalPeriodInput), async (req, res) => {
    try {
      // Check role authorization - use currentRole from session
      const userRole = req.session.currentRole;
      if (!hasRolePermission(userRole, "company.privileged")) {
        return res.status(403).json({
          message: "Only Admins and Owners can close fiscal periods",
        });
      }

      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      const { periodStartDate, periodEndDate, retainedEarningsAccountId, notes, managementAction } = req.body;
      if (managementAction) return res.json(await changeManagementPeriodForRequest(req, req.session.currentCompanyId));

      // Validate required fields
      if (!periodStartDate || !periodEndDate || !retainedEarningsAccountId) {
        return res.status(400).json({
          message: "Period start date, end date, and retained earnings account are required",
        });
      }

      // Parse and validate retained earnings account ID
      const accountId = parseInt(retainedEarningsAccountId);
      if (isNaN(accountId)) {
        return res.status(400).json({
          message: "Invalid retained earnings account ID",
        });
      }

      // Validate dates are valid and in correct order
      const startDate = new Date(periodStartDate);
      const endDate = new Date(periodEndDate);

      if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
        return res.status(400).json({
          message: "Invalid date format. Use YYYY-MM-DD",
        });
      }

      if (startDate > endDate) {
        return res.status(400).json({
          message: "Period start date must be before or equal to end date",
        });
      }

      // Validate retained earnings account exists and is an Equity account
      const refusal = await retainedEarningsAccountRefusal(accountId, req.session.currentCompanyId);
      if (refusal) return res.status(refusal.status).json({ message: refusal.message });

      const closure = await storage.closeFiscalPeriod(
        req.session.currentCompanyId,
        periodStartDate,
        periodEndDate,
        accountId,
        getSessionUserId(req),
        notes,
        // The close writes its audit row in its own transaction (wave 17 A).
        { username: req.session.username || "unknown" }
      );

      res.json(closure);
    } catch (error: unknown) {
      const status = error instanceof FiscalPeriodCloseError ? error.status : errorStatus(error);
      res.status(status).json({ message: getErrorMessage(error) });
    }
  });

  registerFiscalReopenAndSalesRoutes(app);

  // Get individual POS transactions for a specific location
  app.get(
    "/api/financial/sales/:locationId/transactions",
    requireAuth,
    async (req, res, next) => {
      // Credit Sales synthetic group (-1) doesn't need POS location validation
      if (req.params.locationId === "-1") return next();
      return checkPOSLocation(req, res, next);
    },
    async (req, res) => {
      try {
        if (!req.session.currentCompanyId) {
          return res.status(400).json({ message: "No company selected" });
        }

        const locationId = parseInt(req.params.locationId);
        if (isNaN(locationId)) {
          return res.status(400).json(apiError("INVALID_LOCATION_ID"));
        }

        const { startDate, endDate } = req.query;

        // Build query conditions — credit sales group uses isCreditSale flag, not locationId
        const conditions = [
          eq(vouchers.companyId, req.session.currentCompanyId),
          eq(vouchers.voucherType, "Sales"),
          isNull(vouchers.deletedAt),
          eq(vouchers.optional, false),
        ];

        if (locationId === -1) {
          conditions.push(eq(vouchers.isCreditSale, true));
        } else {
          conditions.push(eq(vouchers.locationId, locationId));
        }

        if (startDate) {
          conditions.push(sql`${vouchers.voucherDate} >= ${startDate}`);
        }

        if (endDate) {
          conditions.push(sql`${vouchers.voucherDate} <= ${endDate}`);
        }

        // Get all sales vouchers for this location with details
        const salesVouchers = await db
          .select()
          .from(vouchers)
          .where(and(...conditions))
          .orderBy(sql`${vouchers.voucherDate} DESC, ${vouchers.createdAt} DESC`);

        // Batch-fetch sales items and posted payment/customer entries in parallel
        const voucherIds = salesVouchers.map((v) => v.id);
        const [allSalesItems, paymentEntries, nativeZmwVouchers] = await Promise.all([
          loadSalesVoucherItems(voucherIds),
          loadSalesPaymentEntries(req.session.currentCompanyId, voucherIds),
          withPosZmwNativeTotals(
            salesVouchers.filter((voucher) => voucher.currency === "ZMW" || voucher.currency === "CFA")
          ),
        ]);
        const nativeZmwById = new Map(nativeZmwVouchers.map((voucher) => [voucher.id, voucher.nativeZmwTotal]));

        const itemsByVoucher = new Map<number, typeof allSalesItems>();
        for (const item of allSalesItems) {
          if (item.voucherId === null) continue;
          const arr = itemsByVoucher.get(item.voucherId) || [];
          arr.push(item);
          itemsByVoucher.set(item.voucherId, arr);
        }

        const accounts = indexTransactionPaymentAccounts(salesVouchers, itemsByVoucher, paymentEntries);
        const transactions = projectFinancialTransactions(salesVouchers, itemsByVoucher, nativeZmwById, accounts);

        const retailTransactions = await loadRetailSalesTransactions(req.session.currentCompanyId, {
          startDate,
          endDate,
          locationId,
          isCreditSale: locationId === -1,
        });
        res.json(
          [...transactions, ...retailTransactions].sort((a, b) =>
            String(b.voucherDate).localeCompare(String(a.voucherDate))
          )
        );
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}

type SalesVoucher = typeof vouchers.$inferSelect;
type SalesItemsByVoucher = Map<number, Awaited<ReturnType<typeof loadSalesVoucherItems>>>;
type SalePaymentEntries = Awaited<ReturnType<typeof loadSalesPaymentEntries>>;

function indexTransactionPaymentAccounts(
  salesVouchers: SalesVoucher[],
  itemsByVoucher: SalesItemsByVoucher,
  paymentEntries: SalePaymentEntries
) {
  // Keep account lookup separate from sales items so extra ledger/customer
  // matches never multiply transactions, quantities or amounts.
  const voucherById = new Map(salesVouchers.map((voucher) => [voucher.id, voucher]));
  const cashAccountByVoucher = new Map<number, string>();
  const bankAccountByVoucher = new Map<number, string>();
  const customerByVoucher = new Map<number, string>();
  const creditAccountByVoucher = new Map<number, { name: string; linked: boolean }>();
  for (const entry of paymentEntries) {
    const voucher = voucherById.get(entry.voucherId);
    if (!voucher) continue;
    // A negative sale reverses the payment side.
    const paymentAmount = salePaymentSideAmount(voucher, itemsByVoucher.get(voucher.id), entry);
    if (!toMoney(paymentAmount).gt(0)) continue;

    const id = voucher.id;
    if (entry.customerName && !customerByVoucher.has(id)) {
      customerByVoucher.set(id, entry.customerName);
    }
    if (entry.accountType === "Cash" && entry.accountName && !cashAccountByVoucher.has(id)) {
      cashAccountByVoucher.set(id, entry.accountName);
    }
    const bankName = entry.bankName || (entry.accountType === "Bank" ? entry.accountName : null);
    if (bankName && !bankAccountByVoucher.has(id)) {
      bankAccountByVoucher.set(id, bankName);
    }
    indexCreditAccount(creditAccountByVoucher, voucher, entry);
  }
  return { cashAccountByVoucher, bankAccountByVoucher, customerByVoucher, creditAccountByVoucher };
}

function projectFinancialTransactions(
  salesVouchers: SalesVoucher[],
  itemsByVoucher: SalesItemsByVoucher,
  nativeZmwById: Map<number, string | undefined>,
  accounts: ReturnType<typeof indexTransactionPaymentAccounts>
) {
  const { cashAccountByVoucher, bankAccountByVoucher, customerByVoucher, creditAccountByVoucher } = accounts;
  return salesVouchers.map((voucher) => {
    const items = itemsByVoucher.get(voucher.id) || [];
    const totalQty = sumMoney(items.map((item) => item.quantity)).toNumber();
    const totalAmt = signedSaleTotal(voucher, items).toNumber();
    const cashAccountName = cashAccountByVoucher.get(voucher.id) ?? null;
    const creditAccountName = creditAccountByVoucher.get(voucher.id)?.name ?? null;

    return {
      id: voucher.id,
      voucherNumber: voucher.voucherNumber,
      voucherDate: voucher.voucherDate,
      createdAt: voucher.createdAt,
      description: voucher.description,
      customerName: customerByVoucher.get(voucher.id) ?? creditAccountName,
      cashAccountName,
      paymentAccountName:
        cashAccountName ??
        bankAccountByVoucher.get(voucher.id) ??
        creditAccountName ??
        (voucher.isCreditSale ? "Customer Credit Account" : null),
      totalAmount: totalAmt,
      ...transactionNativeCurrency(voucher, nativeZmwById.get(voucher.id)),
      totalQuantity: totalQty,
      itemCount: items.length,
      items,
    };
  });
}

function indexCreditAccount(
  creditAccountByVoucher: Map<number, { name: string; linked: boolean }>,
  voucher: SalesVoucher,
  entry: SalePaymentEntries[number]
) {
  const id = voucher.id;
  if (voucher.isCreditSale && entry.accountType === "Asset" && entry.accountName) {
    const previous = creditAccountByVoucher.get(id);
    if (!previous || (!previous.linked && entry.customerName)) {
      creditAccountByVoucher.set(id, { name: entry.accountName, linked: !!entry.customerName });
    }
  }
}

function transactionNativeCurrency(voucher: SalesVoucher, nativeZmwTotal: string | undefined) {
  if (voucher.currency !== "ZMW" && voucher.currency !== "CFA") return {};
  return { currency: voucher.currency, exchangeRate: voucher.exchangeRate, nativeZmwTotal };
}
