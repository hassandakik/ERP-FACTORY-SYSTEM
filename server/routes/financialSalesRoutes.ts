/**
 * Fiscal-period & financial-sales routes.
 *
 * Fiscal-period close/closures and financial sales summaries (by location,
 * with per-location details and individual POS transactions). Extracted from
 * fiscalTransferRoutes.ts as a sub-registrar; behaviour is unchanged.
 */
import type { Express } from "express";
import { getErrorMessage, errorStatus } from "../lib/httpHandlers";
import { eq, and, or, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { loadRetailSalesTransactions } from "./stats/retailSalesReportSource";
import { storage } from "../storage";
import { FiscalPeriodCloseError } from "../storage/accounting/fiscal-periods";
import { requireAuth, checkPOSLocation } from "../auth";
import { bankAccounts, customers, ledgerAccounts, salesItems, stockItems, voucherEntries, vouchers } from "@shared/schema";
import { sumMoney, toMoney } from "../lib/money";
import { registerFiscalReopenAndSalesRoutes } from "./registerFiscalReopenAndSalesRoutes";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../lib/validateRequest";

// The handler keeps its own required-field and date checks and messages.
const closeFiscalPeriodInput = {
  query: emptyQuery,
  body: z.strictObject({
    periodStartDate: z.string().optional(),
    periodEndDate: z.string().optional(),
    retainedEarningsAccountId: z.union([z.number(), z.string()]).nullable().optional(),
    notes: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

export function registerFinancialSalesRoutes(app: Express) {
  app.post("/api/fiscal-period/close", requireAuth, validateRequest(closeFiscalPeriodInput), async (req, res) => {
    try {
      // Check role authorization - use currentRole from session
      const userRole = req.session.currentRole;
      if (userRole !== "Admin" && userRole !== "Owner" && userRole !== "Developer") {
        return res.status(403).json({
          message: "Only Admins and Owners can close fiscal periods",
        });
      }

      if (!req.session.currentCompanyId) {
        return res.status(400).json({ message: "No company selected" });
      }

      const { periodStartDate, periodEndDate, retainedEarningsAccountId, notes } = req.body;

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
      const retainedEarningsAccount = await storage.getLedgerAccountById(accountId);
      if (!retainedEarningsAccount) {
        return res.status(400).json({
          message: "Retained earnings account not found",
        });
      }
      if (retainedEarningsAccount.accountType !== "Equity") {
        return res.status(400).json({
          message: "Retained earnings account must be an Equity account",
        });
      }
      if (retainedEarningsAccount.companyId !== req.session.currentCompanyId) {
        return res.status(403).json({
          message: "Retained earnings account belongs to a different company",
        });
      }

      const closure = await storage.closeFiscalPeriod(
        req.session.currentCompanyId,
        periodStartDate,
        periodEndDate,
        accountId,
        req.session.userId!,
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
          return res.status(400).json({ message: "Invalid location ID" });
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
        const [allSalesItems, paymentEntries] = await Promise.all([
          voucherIds.length > 0
            ? db
                .select({
                  id: salesItems.id,
                  voucherId: salesItems.voucherId,
                  stockItemId: salesItems.stockItemId,
                  stockItemName: stockItems.name,
                  quantity: salesItems.quantity,
                  sellingPrice: salesItems.sellingPrice,
                  totalSales: salesItems.totalSales,
                })
                .from(salesItems)
                .leftJoin(stockItems, eq(salesItems.stockItemId, stockItems.id))
                .where(inArray(salesItems.voucherId, voucherIds))
            : Promise.resolve([]),
          // Credit sales debit a customer/receivable ledger, not a cash ledger.
          // Historical imports may only have the linked ledger, without customer_id.
          voucherIds.length > 0
            ? db
                .select({
                  voucherId: voucherEntries.voucherId,
                  debitAmount: voucherEntries.debitAmount,
                  creditAmount: voucherEntries.creditAmount,
                  accountName: ledgerAccounts.name,
                  accountType: ledgerAccounts.accountType,
                  bankName: bankAccounts.name,
                  customerName: customers.legalName,
                })
                .from(voucherEntries)
                .leftJoin(
                  ledgerAccounts,
                  and(
                    eq(voucherEntries.ledgerAccountId, ledgerAccounts.id),
                    eq(ledgerAccounts.companyId, req.session.currentCompanyId)
                  )
                )
                .leftJoin(
                  bankAccounts,
                  and(
                    eq(voucherEntries.bankAccountId, bankAccounts.id),
                    eq(bankAccounts.companyId, req.session.currentCompanyId)
                  )
                )
                .leftJoin(
                  customers,
                  and(
                    eq(customers.companyId, req.session.currentCompanyId),
                    or(
                      eq(customers.id, voucherEntries.customerId),
                      and(isNull(voucherEntries.customerId), eq(customers.ledgerAccountId, ledgerAccounts.id))
                    )
                  )
                )
                .where(
                  and(
                    eq(voucherEntries.companyId, req.session.currentCompanyId),
                    inArray(voucherEntries.voucherId, voucherIds)
                  )
                )
                .orderBy(voucherEntries.id, customers.id)
            : Promise.resolve([]),
        ]);

        const itemsByVoucher = new Map<number, typeof allSalesItems>();
        for (const item of allSalesItems) {
          const arr = itemsByVoucher.get(item.voucherId!) || [];
          arr.push(item);
          itemsByVoucher.set(item.voucherId!, arr);
        }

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
          const paymentAmount = toMoney(voucher.totalAmount).lt(0) ? entry.creditAmount : entry.debitAmount;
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
          if (voucher.isCreditSale && entry.accountType === "Asset" && entry.accountName) {
            const previous = creditAccountByVoucher.get(id);
            if (!previous || (!previous.linked && entry.customerName)) {
              creditAccountByVoucher.set(id, { name: entry.accountName, linked: !!entry.customerName });
            }
          }
        }

        const transactions = salesVouchers.map((voucher) => {
          const items = itemsByVoucher.get(voucher.id) || [];
          const totalQty = sumMoney(items.map((item) => item.quantity)).toNumber();
          const totalAmt = toMoney(voucher.totalAmount).toNumber();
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
            totalQuantity: totalQty,
            itemCount: items.length,
            items,
          };
        });

        const retailTransactions = await loadRetailSalesTransactions(req.session.currentCompanyId, {
          startDate, endDate, locationId, isCreditSale: locationId === -1,
        });
        res.json([...transactions, ...retailTransactions].sort((a, b) =>
          String(b.voucherDate).localeCompare(String(a.voucherDate))
        ));
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
