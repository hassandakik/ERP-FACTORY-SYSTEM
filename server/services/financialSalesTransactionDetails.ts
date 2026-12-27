// Extracted from server/routes/financialSalesRoutes.ts
import { eq, and, or, inArray, isNull } from "drizzle-orm";
import { db } from "../db";
import { bankAccounts, customers, ledgerAccounts, salesItems, stockItems, voucherEntries } from "@shared/schema";

/** Sales items (with stock item names) of the listed sales vouchers. */
export function loadSalesVoucherItems(voucherIds: number[]) {
  return voucherIds.length > 0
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
    : Promise.resolve([]);
}

/** Posted entries of the listed sales vouchers with their ledger, bank and customer names. */
export function loadSalesPaymentEntries(companyId: number, voucherIds: number[]) {
  return (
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
            and(eq(voucherEntries.ledgerAccountId, ledgerAccounts.id), eq(ledgerAccounts.companyId, companyId))
          )
          .leftJoin(
            bankAccounts,
            and(eq(voucherEntries.bankAccountId, bankAccounts.id), eq(bankAccounts.companyId, companyId))
          )
          .leftJoin(
            customers,
            and(
              eq(customers.companyId, companyId),
              or(
                eq(customers.id, voucherEntries.customerId),
                and(isNull(voucherEntries.customerId), eq(customers.ledgerAccountId, ledgerAccounts.id))
              )
            )
          )
          .where(and(eq(voucherEntries.companyId, companyId), inArray(voucherEntries.voucherId, voucherIds)))
          .orderBy(voucherEntries.id, customers.id)
      : Promise.resolve([])
  );
}
