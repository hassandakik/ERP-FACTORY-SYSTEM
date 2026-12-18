// Extracted from ./paymentReceiptVoucherPosting.ts
import type Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { customers, ledgerAccounts } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal, parseMoneyInput } from "../../../lib/money";

export class PaymentReceiptInputError extends Error {
  readonly status = 400;
}

export interface PaymentReceiptEntryInput {
  accountType: string;
  accountId: number;
  amount: string | number;
}

export interface PaymentReceiptInput {
  companyId: number;
  voucherType: "Payment" | "Receipt";
  voucherDate: string;
  paymentAccountType: string;
  paymentAccountId: number;
  entries: PaymentReceiptEntryInput[];
  notes: string | null;
  optional: boolean;
  currency: string;
  /** The resolved rate (transaction units per USD) or null for USD. */
  exchangeRate: string | null;
  effectiveDate: string | null;
  /** Idempotency source id for the posting engine. */
  sourceId: string;
  actor: { userId: string | null | undefined; username: string | null | undefined };
  reason: string;
}

/**
 * A payment or receipt voucher's totals, exact: the entries summed in the
 * voucher currency and the base (USD) total stored on the voucher, CFA ÷ rate
 * for non-USD vouchers. Null when an entry amount is not a number.
 */
export function paymentVoucherTotals(
  entries: readonly { amount?: unknown }[],
  currency: string,
  rateRaw: string | number | null
): { transactionTotal: Decimal; baseTotal: Decimal } | null {
  let transactionTotal: Decimal = new MoneyDecimal(0);
  for (const entry of entries) {
    const amount =
      entry.amount === undefined || entry.amount === null || entry.amount === ""
        ? new MoneyDecimal(0)
        : parseMoneyInput(entry.amount as string | number);
    if (!amount) return null;
    transactionTotal = transactionTotal.plus(amount);
  }
  const cfaPerUsd = currency !== "USD" && rateRaw ? parseMoneyInput(rateRaw) : null;
  const baseTotal =
    currency !== "USD" && cfaPerUsd && cfaPerUsd.gt(0) ? transactionTotal.div(cfaPerUsd) : transactionTotal;
  return { transactionTotal, baseTotal };
}

export function computePaymentReceiptVoucherTotals(input: PaymentReceiptInput, tx: DbTransaction) {
  const {
    companyId,
    voucherType,
    voucherDate,
    paymentAccountType,
    paymentAccountId,
    entries,
    notes,
    optional,
    currency: vCurrency,
    exchangeRate: vRateRaw,
    effectiveDate,
  } = input;
  const totals = paymentVoucherTotals(entries, vCurrency, vRateRaw);
  if (!totals) throw new PaymentReceiptInputError("Invalid amount");
  const { baseTotal } = totals;

  // Helper: build the voucher-entry account field set for a given
  // (accountType, accountId).  Handles three things in one place:
  //   1. Validates the referenced row belongs to the current company
  //      (security: prevents cross-company injection).
  //   2. For accountType === "customer", also stamps ledgerAccountId
  //      from the linked customer ledger so the row shows up in BOTH
  //      the Customers view and the linked-ledger view (Phase 4).
  //   3. For accountType === "ledger" where the ledger is linked to a
  //      customer, also stamps customerId for the same reason.
  // The OR clause in factoryCustomerLedger.buildFactoryCustomerLedgerEntries
  // makes this denormalization safe (no double-counting).
  const buildAccountField = async (accountType: string, accountId: number): Promise<Record<string, number>> => {
    const field: Record<string, number> = {};
    if (accountType === "ledger") {
      const [acct] = await tx
        .select({ id: ledgerAccounts.id, companyId: ledgerAccounts.companyId })
        .from(ledgerAccounts)
        .where(eq(ledgerAccounts.id, accountId))
        .limit(1);
      if (!acct || acct.companyId !== companyId) {
        throw new Error(`Ledger account ${accountId} not found in current company.`);
      }
      field.ledgerAccountId = accountId;
      // Auto-fill customerId if this ledger is customer-linked
      const [linkedCust] = await tx
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.ledgerAccountId, accountId), eq(customers.companyId, companyId)))
        .limit(1);
      if (linkedCust) field.customerId = linkedCust.id;
    } else if (accountType === "customer") {
      const [cust] = await tx
        .select({ id: customers.id, ledgerAccountId: customers.ledgerAccountId })
        .from(customers)
        .where(and(eq(customers.id, accountId), eq(customers.companyId, companyId)))
        .limit(1);
      if (!cust) {
        throw new Error(`Customer ${accountId} not found in current company.`);
      }
      field.customerId = accountId;
      if (cust.ledgerAccountId) field.ledgerAccountId = cust.ledgerAccountId;
    } else {
      return directAccountField(accountType, accountId);
    }
    return field;
  };
  return {
    companyId,
    voucherType,
    voucherDate,
    paymentAccountType,
    paymentAccountId,
    entries,
    notes,
    optional,
    vCurrency,
    vRateRaw,
    effectiveDate,
    baseTotal,
    buildAccountField,
  };
}

function directAccountField(accountType: string, accountId: number): Record<string, number> {
  switch (accountType) {
    case "bank": return { bankAccountId: accountId };
    case "supplier": return { supplierId: accountId };
    case "factorySupplier": return { factorySupplierId: accountId };
    case "employee": return { employeeId: accountId };
    case "fixedAsset": return { fixedAssetId: accountId };
    default: return {};
  }
}
