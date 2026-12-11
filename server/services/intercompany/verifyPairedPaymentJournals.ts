import { and, eq } from "drizzle-orm";
import { accountingPostingRequests, intercompanyContainerPayments, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { buildErpVoucherEntries, type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { TARGET_FIELDS } from "../accounting/erp-voucher-posting/erpVoucherPostingHelpers";
import { lockVoucherTx, liveReversalOfTx } from "../accounting/voucherCorrectionHelpers";

type Payment = typeof intercompanyContainerPayments.$inferSelect;
type Entry = typeof voucherEntries.$inferSelect;
type Target = Pick<ErpVoucherLine, "ledgerAccountId" | "bankAccountId" | "supplierId">;
type Leg = {
  companyId: number;
  voucherId: number | null;
  date: string | null;
  key: string | null;
  sourceType: string;
  voucherType: "Receipt" | "Payment";
  debit: Target;
  credit: Target;
};

const AMOUNTS = [
  "debitAmount",
  "creditAmount",
  "baseDebitAmount",
  "baseCreditAmount",
  "transactionDebitAmount",
  "transactionCreditAmount",
  "historicalExchangeRate",
] as const;

type EvidenceEntry = Partial<Record<(typeof TARGET_FIELDS)[number] | (typeof AMOUNTS)[number] | "transactionCurrency" | "rateConvention", unknown>>;

function equalNumber(a: unknown, b: unknown) {
  if (a == null || b == null) return false;
  const left = new MoneyDecimal(String(a));
  const right = new MoneyDecimal(String(b));
  return left.isFinite() && right.isFinite() && left.eq(right);
}

export function matchesPairedPaymentEntries(
  actual: readonly EvidenceEntry[],
  expected: readonly EvidenceEntry[],
): boolean {
  const same = (a: EvidenceEntry, e: EvidenceEntry) =>
    TARGET_FIELDS.every((field) => (a[field] ?? null) === (e[field] ?? null)) &&
    AMOUNTS.every((field) => equalNumber(a[field], e[field])) &&
    a.transactionCurrency === e.transactionCurrency &&
    a.rateConvention === e.rateConvention;
  return actual.length === 2 && expected.length === 2 &&
    ((same(actual[0], expected[0]) && same(actual[1], expected[1])) ||
      (same(actual[1], expected[0]) && same(actual[0], expected[1])));
}

function cashTarget(type: string, id: number): Target {
  if (type === "bank") return { bankAccountId: id };
  if (type === "cash") return { ledgerAccountId: id };
  throw new Error("Unverified paired payment cash account type");
}

function paymentLegs(payment: Payment, reversal: boolean): Leg[] {
  const srcCash = cashTarget(payment.sourceCashType, payment.sourceCashId);
  const dstCash = cashTarget(payment.destinationCashType, payment.destinationCashId);
  const receivable = { ledgerAccountId: payment.sourceReceivableAccountId };
  const payable = { supplierId: payment.destinationSupplierId };
  const date = reversal ? payment.reversalDate : payment.paymentDate;
  const key = reversal ? payment.reversalKey : payment.requestKey;
  return [
    {
      companyId: payment.sourceCompanyId,
      voucherId: reversal ? payment.sourceReversalVoucherId : payment.sourceReceiptVoucherId,
      date, key,
      sourceType: reversal ? "ic-paired-receipt-reversed" : "ic-paired-receipt",
      voucherType: reversal ? "Payment" : "Receipt",
      debit: reversal ? receivable : srcCash,
      credit: reversal ? srcCash : receivable,
    },
    {
      companyId: payment.destinationCompanyId,
      voucherId: reversal ? payment.destinationReversalVoucherId : payment.destinationPaymentVoucherId,
      date, key,
      sourceType: reversal ? "ic-paired-payment-reversed" : "ic-paired-payment",
      voucherType: reversal ? "Receipt" : "Payment",
      debit: reversal ? dstCash : payable,
      credit: reversal ? payable : dstCash,
    },
  ];
}

function expectedEntries(payment: Payment, leg: Leg) {
  const transaction = payment.transactionCurrency === "USD" ? null : {
    currency: payment.transactionCurrency,
    amount: payment.transactionAmount,
    rate: payment.historicalRate,
  };
  return buildErpVoucherEntries([
    { ...leg.debit, debit: payment.baseAmount, transaction },
    { ...leg.credit, credit: payment.baseAmount, transaction },
  ]);
}

async function verifyLegTx(tx: DbTransaction, payment: Payment, leg: Leg) {
  if (!leg.voucherId || !leg.date || !leg.key) throw new Error("Missing paired cash voucher identity");
  await assertTransactionCompanyScope(tx, leg.companyId);
  const voucher = await lockVoucherTx(tx, leg.voucherId, leg.companyId);
  const [marker] = await tx.select().from(accountingPostingRequests).where(and(
    eq(accountingPostingRequests.companyId, leg.companyId),
    eq(accountingPostingRequests.voucherId, leg.voucherId),
    eq(accountingPostingRequests.sourceType, leg.sourceType),
    eq(accountingPostingRequests.sourceId, leg.key),
    eq(accountingPostingRequests.idempotencyKey, leg.sourceType + ":" + leg.key),
  )).limit(1);
  if (!marker || !voucher.postedByEngine || voucher.optional || voucher.deletedAt ||
      voucher.sourceModule !== "INTERCOMPANY_CONTAINER" || voucher.voucherType !== leg.voucherType ||
      voucher.voucherDate !== leg.date || (voucher.effectiveDate && voucher.effectiveDate !== leg.date) ||
      voucher.currency !== payment.transactionCurrency || !equalNumber(voucher.exchangeRate, payment.historicalRate) ||
      !new MoneyDecimal(voucher.totalAmount).toDecimalPlaces(2).eq(payment.baseAmount) ||
      voucher.reversalOfVoucherId != null || await liveReversalOfTx(tx, leg.companyId, leg.voucherId) !== null)
    throw new Error("Paired payment voucher identity or accounting header does not reconcile");
  const entries: Entry[] = await tx.select().from(voucherEntries).where(and(
    eq(voucherEntries.companyId, leg.companyId), eq(voucherEntries.voucherId, leg.voucherId),
  )).for("update");
  if (!matchesPairedPaymentEntries(entries, expectedEntries(payment, leg)))
    throw new Error("Paired payment voucher accounts, amounts or FX evidence do not reconcile");
}

/** Verify the actual immutable voucher pair, not merely the payment row or its audit JSON.
 * Call inside the same source-company advisory-lock transaction as payment/reversal. */
export async function assertPairedPaymentJournalsTx(tx: DbTransaction, payment: Payment) {
  if (payment.status !== "confirmed" && payment.status !== "reversed")
    throw new Error("Unknown paired payment status");
  const legs = paymentLegs(payment, false);
  if (payment.status === "reversed") legs.push(...paymentLegs(payment, true));
  if (new Set(legs.map((leg) => leg.voucherId)).size !== legs.length)
    throw new Error("Paired payment voucher identities must be distinct");
  for (const leg of legs) await verifyLegTx(tx, payment, leg);
}
