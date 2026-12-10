/**
 * The create path of POST /api/vouchers/payment-receipt (Payment / Receipt
 * against ledger, cash, bank, customer, supplier, factory supplier, employee
 * or fixed-asset accounts), on the caller's transaction. Shared by the live
 * route and by the Phase 9 cloud replay of a factory LAN payment, so both
 * post exactly the same voucher, entries, employee balances and audit.
 */
import { eq } from "drizzle-orm";
import { vouchers } from "@shared/schema";
import { factorySettings as fSettings, factoryDaybookEntries as fde } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { syncEmployeeBalancesFromEntries } from "../../../routes/helpers/_helpers";
import { writeVoucherAuditTx } from "../../../routes/helpers/voucherAuditTrail";
import { erpRateToDaybookFxRateToUsd } from "../currencyAmounts";
import { postManualVoucherTx } from "../erp-voucher-posting/erpVoucherPosting";
import { computePaymentReceiptVoucherTotals, type PaymentReceiptInput } from "./computePaymentReceiptVoucherTotals";
export {
  PaymentReceiptInputError,
  paymentVoucherTotals,
  type PaymentReceiptEntryInput,
  type PaymentReceiptInput,
} from "./computePaymentReceiptVoucherTotals";
import { buildPaymentReceiptVoucherEntries } from "./buildPaymentReceiptVoucherEntries";

export async function postPaymentReceiptVoucherTx(tx: DbTransaction, input: PaymentReceiptInput) {
  const paymentReceiptVoucherTotals = computePaymentReceiptVoucherTotals(input, tx);
  const {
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
  } = paymentReceiptVoucherTotals;

  const paymentReceiptVoucherEntries = await buildPaymentReceiptVoucherEntries({
    buildAccountField,
    paymentAccountType,
    paymentAccountId,
    entries,
    notes,
    vCurrency,
    vRateRaw,
    voucherType,
  });
  const { voucherEntriesToCreate } = paymentReceiptVoucherEntries;

  // Phase 22 (B): an active voucher posts through the central engine (number
  // allocated there); an optional one keeps a direct insert with an
  // allocated number (it is off the ledger and may be unbalanced).
  const posted = await postManualVoucherTx(tx, {
    companyId,
    voucherType,
    voucherDate,
    description: notes || null,
    currency: vCurrency,
    exchangeRate: vRateRaw ? String(vRateRaw) : null,
    effectiveDate: effectiveDate || null,
    optional: optional === true,
    optionalTotalAmount: baseTotal.toFixed(6),
    entries: voucherEntriesToCreate,
    source: { type: "payment-receipt-legacy", id: input.sourceId },
    actor: { userId: input.actor.userId, username: input.actor.username, reason: input.reason },
  });
  if (posted.replayed) return { voucher: posted.voucher, entries: posted.entries, replayed: true };
  const createdVoucher = posted.voucher;
  const createdEntries = posted.entries;

  // Wave 12: employee balances and the audit row are written in this transaction.
  if (!createdVoucher.optional) {
    await syncEmployeeBalancesFromEntries(createdEntries, companyId, false, tx);
  }
  await writeVoucherAuditTx(tx, {
    actor: {
      userId: input.actor.userId,
      username: input.actor.username,
      companyId,
    },
    action: "create",
    voucherId: createdVoucher.id,
    before: null,
    after: { voucher: createdVoucher, entries: createdEntries },
  });

  return { voucher: createdVoucher, entries: createdEntries, replayed: false };
}

/** Factory daybook row for a Payment/Receipt voucher of a company with factory settings. */
export async function writePaymentReceiptDaybookEntry(
  executor: Pick<DbTransaction, "select" | "insert">,
  companyId: number,
  voucher: typeof vouchers.$inferSelect
): Promise<void> {
  const cid = companyId;
  const [fSetting] = await executor.select().from(fSettings).where(eq(fSettings.companyId, cid));
  if (fSetting) {
    const vType = voucher.voucherType;
    const txType = vType === "Payment" ? "PAYMENT" : vType === "Receipt" ? "RECEIPT" : "JOURNAL";
    const daybookCurrency = voucher.currency || "USD";
    // vouchers.totalAmount now stores the historical base (USD) amount.
    // transactionTotal (CFA) = baseTotal * cfaPerUsd for non-USD vouchers.
    const daybookBaseTotal = toMoney(voucher.totalAmount);
    const daybookRate = voucher.exchangeRate ? toMoney(voucher.exchangeRate) : new MoneyDecimal(1);
    // Reconstruct the original CFA total: base × rate (TRANSACTION_PER_BASE).
    const daybookAmtCurrency =
      daybookCurrency !== "USD" && daybookRate.gt(0) ? daybookBaseTotal.times(daybookRate) : daybookBaseTotal;
    // factory_daybook_entries.fx_rate_to_usd expects USD-per-foreign-unit.
    // The ERP voucher stores CFA-per-USD (TRANSACTION_PER_BASE), so we invert.
    const daybookFxRateToUsd = erpRateToDaybookFxRateToUsd(daybookCurrency, "USD", voucher.exchangeRate);
    await executor.insert(fde).values({
      companyId: cid,
      txDate: voucher.voucherDate,
      txType,
      referenceId: voucher.id,
      referenceTable: "vouchers",
      description: voucher.description || `${vType} voucher #${voucher.voucherNumber}`,
      currencyCode: daybookCurrency,
      amountCurrency: daybookAmtCurrency.toFixed(),
      fxRateToUsd: daybookFxRateToUsd,
      amountUsd: daybookBaseTotal.toFixed(),
      createdBy: null,
      effectiveDate: voucher.effectiveDate || null,
    });
  }
}
