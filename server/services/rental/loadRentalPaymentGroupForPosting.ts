// Extracted from ./rentalPaymentPostingServicePostGroupCore.ts
import { db } from "../../db";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { toMoney } from "../../lib/money";
import { type RentalModule } from "../../routes/rental/shared";
import { type ErpVoucherLine, postErpVoucherTx, postErpEntriesTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { priceKitwePaymentWithRealizedFx } from "./kitweRentPayableSettlement";
import type { RentalContractRef, RentalPostingError, RentalUnitRef } from "./rentalPaymentPostingServiceTypes";

/**
 * Booked-payable settlement (realized FX against the accrued payable) applies
 * only to the payment phase of a non-USD ERP calendar-month landlord lease.
 */
function assertBookedPayableSettlementScope(
  mod: RentalModule,
  contract: RentalContractRef,
  currency: string,
  phase: string
): void {
  if (mod !== "ERP" || contract.billingPolicy !== "CALENDAR_MONTH" || currency === "USD" || phase !== "payment") {
    throw new Error("KITWE_RENT_SETTLEMENT_SCOPE_INVALID");
  }
}

export async function loadRentalPaymentGroupForPosting(
  opts: {
    companyId: number;
    module: RentalModule;
    contract: RentalContractRef;
    unit: RentalUnitRef | null;
    cashAccountId: number | null;
    allocs: Array<{
      forYear: number;
      forMonth: number;
      chunk: string;
      ledgerRowId: number | null;
    }>;
    totalAmountStr: string;
    paymentDate: string;
    asOfDate: string;
    currency: string;
    /** ERP TRANSACTION_PER_BASE rate (foreign-per-USD). "1" for USD contracts. */
    exchangeRate: string;
    narration: string;
    shopExpenseAccountName: string;
    incomeAccountName: string;
    isSharedPayment?: boolean;
    groupId: string;
  },
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0]
) {
  const {
    companyId,
    module: mod,
    contract,
    unit,
    cashAccountId,
    allocs,
    totalAmountStr,
    paymentDate,
    currency,
    exchangeRate,
    narration,
    shopExpenseAccountName,
    incomeAccountName,
    isSharedPayment,
    groupId,
  } = opts;

  /**
   * Phase 22 (B): one line in the payment's currency (native amount; a non-USD
   * line carries its rate), posted through the central engine.
   */
  const foreign = String(currency || "USD").toUpperCase() !== "USD";
  function line(
    ledgerAccountId: number,
    side: "debit" | "credit",
    native: Decimal.Value,
    text: string
  ): ErpVoucherLine {
    const amount = toMoney(native);
    return {
      ledgerAccountId,
      debit: side === "debit" ? amount : 0,
      credit: side === "credit" ? amount : 0,
      narration: text,
      transaction: foreign ? { currency, amount, rate: exchangeRate } : null,
    };
  }
  async function post(input: {
    voucherNumber: string;
    voucherType: string;
    description: string;
    phase: string;
    lines: ErpVoucherLine[];
    useKitweBookedPayable?: boolean;
  }) {
    const header = {
      companyId,
      voucherNumber: input.voucherNumber,
      voucherType: input.voucherType,
      voucherDate: paymentDate,
      description: input.description,
      currency,
      exchangeRate: foreign ? exchangeRate : null,
      source: { type: "rental-payment", id: `${companyId}:${groupId}`, revision: input.phase },
    };
    if (input.useKitweBookedPayable) {
      assertBookedPayableSettlementScope(mod, contract, currency, input.phase);
      const entries = await priceKitwePaymentWithRealizedFx(tx, input.lines, { companyId, currency });
      return (await postErpEntriesTx(tx, { ...header, entries })).voucher;
    }
    const posted = await postErpVoucherTx(tx, { ...header, lines: input.lines });
    return posted.voucher;
  }

  // Never mark a rent payment POSTED without a valid company-local ledger counterpart.
  // Historically this returned null yet the caller still marked monthly
  // allocations as paid, leaving a missing cash voucher and phantom settlement.
  if (!cashAccountId || !Number.isSafeInteger(cashAccountId) || cashAccountId <= 0) {
    const error: RentalPostingError = new Error("RENTAL_PAYMENT_CASH_ACCOUNT_REQUIRED");
    error.status = 409;
    throw error;
  }

  const accountValid = (
    await tx.execute(sql`
    SELECT id FROM ledger_accounts
    WHERE id=${cashAccountId} AND company_id=${companyId}
      AND active=TRUE AND deleted_at IS NULL
    LIMIT 1
  `)
  ).rows;
  if (accountValid.length !== 1) {
    const error: RentalPostingError = new Error("RENTAL_PAYMENT_CASH_ACCOUNT_NOT_AVAILABLE_IN_COMPANY");
    error.status = 409;
    throw error;
  }

  const isShop = isSharedPayment || unit?.unitType === "SHOP";
  return {
    companyId,
    mod,
    contract,
    cashAccountId,
    allocs,
    totalAmountStr,
    paymentDate,
    currency,
    narration,
    shopExpenseAccountName,
    incomeAccountName,
    groupId,
    line,
    post,
    isShop,
  };
}
