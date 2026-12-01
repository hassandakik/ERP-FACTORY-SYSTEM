// Extracted from ./registerPosSaleCreateRoute.ts
import { and, eq, sql } from "drizzle-orm";
import { customerBalances, factoryDaybookEntries, factoryPosSales } from "@shared/schema";
import type { DbTransaction } from "../../../../db";
import { toMoney } from "../../../../lib/money";
import { usdAtRate } from "./sale-write-amounts";
import type { PreparedPosSale } from "./posSaleCreatePrepare";

/** One POS sale being written inside its transaction. */
export interface SaleWriteContext {
  tx: DbTransaction;
  sale: PreparedPosSale;
  saleId: number;
  saleNumber: string;
}

function createdByUser(userId: number | null) {
  return userId === null ? null : String(userId);
}

function salePaymentValues(sale: PreparedPosSale) {
  if (!sale.isCredit) return { paymentType: "CASH", depositAmount: "0" };
  return { paymentType: "CREDIT", depositAmount: sale.depositAmt.toFixed(2) };
}

export async function insertSaleRecordTx(tx: DbTransaction, sale: PreparedPosSale, saleNumber: string) {
  const [row] = await tx
    .insert(factoryPosSales)
    .values({
      companyId: sale.companyId,
      saleNumber,
      txDate: sale.saleDate,
      locationId: sale.locationId || null,
      customerName: sale.customerName || null,
      customerId: sale.parsedCustomerId,
      notes: sale.notes || null,
      totalAmount: sale.totalAmount.toFixed(2),
      currencyCode: sale.currencyCode || "USD",
      cashAccountId: sale.cashAccountId || null,
      ...salePaymentValues(sale),
      status: "COMPLETED",
      ...(sale.refs.length ? { hasRefSacs: true } : {}),
      createdBy: sale.refContext?.userId ?? createdByUser(sale.userId),
      expensesJson: sale.expenseRows.length > 0 ? JSON.stringify(sale.expenseRows) : null,
    })
    .returning();
  return row;
}

export async function insertSaleDaybookTx({ tx, sale, saleId, saleNumber }: SaleWriteContext) {
  const { companyId, customerName, rate } = sale;
  // 4. Create daybook entry for the sale (USD at the sale-date factory rate)
  await tx.insert(factoryDaybookEntries).values({
    companyId,
    txDate: sale.saleDate,
    txType: "BALE_SALE",
    referenceId: saleId,
    referenceTable: "factory_pos_sales",
    description: `Factory POS Sale ${saleNumber}${customerName ? ` – ${customerName}` : ""}${sale.isCredit ? " [CREDIT]" : ""}`,
    currencyCode: sale.currencyCode || "USD",
    amountCurrency: sale.totalAmount.toFixed(2),
    fxRateToUsd: rate,
    amountUsd: usdAtRate(sale.totalAmount, rate),
    // factory_daybook_entries.created_by is a varchar column.
    createdBy: createdByUser(sale.userId),
  });

  // 4b. Create daybook entries for each expense/deduction
  for (const exp of sale.expenseRows) {
    await tx.insert(factoryDaybookEntries).values({
      companyId,
      txDate: sale.saleDate,
      txType: "POS_EXPENSE",
      referenceId: saleId,
      referenceTable: "factory_pos_sales",
      description: `${exp.description || "Deduction"} – POS ${saleNumber}${customerName ? ` (${customerName})` : ""}`,
      currencyCode: sale.currencyCode || "USD",
      amountCurrency: exp.amount.toFixed(2),
      fxRateToUsd: rate,
      amountUsd: usdAtRate(exp.amount, rate),
      createdBy: createdByUser(sale.userId),
    });
  }
}

// 5a. CREDIT sale — update customer balance
export async function recordCreditBalanceTx({ tx, sale, saleId, saleNumber }: SaleWriteContext) {
  const { companyId, parsedCustomerId, totalAmount, depositAmt } = sale;
  if (!(sale.isCredit && parsedCustomerId)) return;
  // Compute current running balance for this customer
  const [balRow] = await tx
    .select({ net: sql<string>`COALESCE(SUM(debit_amount::numeric - credit_amount::numeric), 0)` })
    .from(customerBalances)
    .where(and(eq(customerBalances.customerId, parsedCustomerId), eq(customerBalances.companyId, companyId)));
  const runningBefore = toMoney(balRow?.net);

  // DR customer for full sale amount
  const balAfterSale = runningBefore.plus(totalAmount);
  await tx.insert(customerBalances).values({
    companyId,
    customerId: parsedCustomerId,
    transactionDate: sale.saleDate,
    transactionType: "SALE",
    referenceId: saleId,
    referenceType: "FACTORY_POS_SALE",
    debitAmount: totalAmount.toFixed(2),
    creditAmount: "0",
    balance: balAfterSale.toFixed(2),
    currency: sale.currencyCode || "USD",
    description: `POS Sale ${saleNumber}`,
  });

  // CR customer for any deposit received
  if (depositAmt > 0) {
    const balAfterDeposit = balAfterSale.minus(depositAmt);
    await tx.insert(customerBalances).values({
      companyId,
      customerId: parsedCustomerId,
      transactionDate: sale.saleDate,
      transactionType: "PAYMENT",
      referenceId: saleId,
      referenceType: "FACTORY_POS_DEPOSIT",
      debitAmount: "0",
      creditAmount: depositAmt.toFixed(2),
      balance: balAfterDeposit.toFixed(2),
      currency: sale.currencyCode || "USD",
      description: `Deposit on POS Sale ${saleNumber}`,
    });
  }
}
