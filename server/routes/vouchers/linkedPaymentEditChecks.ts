import Decimal from "decimal.js";
import { voucherEntries, vouchers } from "@shared/schema";

import type { CentralPaymentReceiptBody } from "./buildLegacyPaymentReceiptEditTarget";
type Voucher = typeof vouchers.$inferSelect;
type Entry = typeof voucherEntries.$inferSelect;
type Refuse = () => never;
function safePositiveMoney(value: unknown): Decimal | null {
  try {
    const amount = new Decimal(String(value ?? ""));
    return amount.isFinite() && amount.gt(0) ? amount : null;
  } catch {
    return null;
  }
}

export function isActivePaymentReceiptType(value: unknown): value is "Payment" | "Receipt" {
  return value === "Payment" || value === "Receipt";
}

function datesMatch(lockedVoucher: Voucher, body: CentralPaymentReceiptBody) {
  const originalDate = String(lockedVoucher.voucherDate).slice(0, 10);
  const requestDate = String(body.voucherDate ?? "").slice(0, 10);
  const originalEffectiveDate = lockedVoucher.effectiveDate ? String(lockedVoucher.effectiveDate).slice(0, 10) : null;
  const requestedEffectiveDate = body.effectiveDate ? String(body.effectiveDate).slice(0, 10) : null;
  return requestDate === originalDate && requestedEffectiveDate === originalEffectiveDate;
}
function currencyMatches(lockedVoucher: Voucher, body: CentralPaymentReceiptBody) {
  const originalCurrency = String(lockedVoucher.currency || "USD").toUpperCase();
  const requestedCurrency = String(body.currency || "USD").toUpperCase();
  const suppliedRate = safePositiveMoney(body.exchangeRate);
  const sameRate =
    originalCurrency === "USD" ||
    (suppliedRate !== null &&
      lockedVoucher.exchangeRate != null &&
      suppliedRate.eq(String(lockedVoucher.exchangeRate)));
  return requestedCurrency === originalCurrency && sameRate;
}
function singleLedger(body: CentralPaymentReceiptBody) {
  return (
    body.paymentAccountType === "ledger" &&
    Array.isArray(body.entries) &&
    body.entries.length === 1 &&
    body.entries[0]?.accountType === "ledger"
  );
}
export function verifyLinkedHeader(lockedVoucher: Voucher, body: CentralPaymentReceiptBody, refuse: Refuse) {
  if (
    !isActivePaymentReceiptType(lockedVoucher.voucherType) ||
    lockedVoucher.optional ||
    body.optional === true ||
    body.voucherType !== lockedVoucher.voucherType ||
    !datesMatch(lockedVoucher, body) ||
    !currencyMatches(lockedVoucher, body) ||
    !sameNotes(body, lockedVoucher) ||
    !singleLedger(body)
  )
    refuse();
}
function invalidLedger(line: Entry) {
  return (
    !line.ledgerAccountId ||
    line.bankAccountId ||
    line.customerId ||
    line.supplierId ||
    line.factorySupplierId ||
    line.employeeId ||
    line.fixedAssetId
  );
}
function linesBySide(oldEntries: Entry[], refuse: Refuse) {
  if (oldEntries.length !== 2) refuse();
  const debit = oldEntries.find((line) => new Decimal(line.debitAmount || "0").gt(0));
  const credit = oldEntries.find((line) => new Decimal(line.creditAmount || "0").gt(0));
  if (!debit || !credit || debit.id === credit.id || oldEntries.some(invalidLedger)) {
    refuse();
  }
  return { debit, credit };
}
function nativeAmount(contraLine: Entry, lockedVoucher: Voucher) {
  const originalAmount = new Decimal(
    contraLine.transactionCurrency
      ? (lockedVoucher.voucherType === "Receipt"
          ? contraLine.transactionCreditAmount
          : contraLine.transactionDebitAmount) || "0"
      : (lockedVoucher.voucherType === "Receipt" ? contraLine.creditAmount : contraLine.debitAmount) || "0"
  );
  return originalAmount;
}
export function linkedSides(
  oldEntries: Entry[],
  lockedVoucher: Voucher,
  body: CentralPaymentReceiptBody,
  refuse: Refuse
) {
  const { debit, credit } = linesBySide(oldEntries, refuse);
  const cashLine = lockedVoucher.voucherType === "Receipt" ? debit : credit;
  const contraLine = lockedVoucher.voucherType === "Receipt" ? credit : debit;
  const originalAmount = nativeAmount(contraLine, lockedVoucher);
  const submittedAmount = safePositiveMoney(body.entries[0]?.amount);
  if (
    !submittedAmount ||
    !originalAmount.gt(0) ||
    !submittedAmount.eq(originalAmount) ||
    !new Decimal(debit.debitAmount || "0").eq(credit.creditAmount || "0")
  ) {
    refuse();
  }
  return { cashLine, contraLine };
}
export function replacementIds(body: CentralPaymentReceiptBody, refuse: Refuse) {
  const cashAccountId = Number(body.paymentAccountId);
  const contraAccountId = Number(body.entries[0]?.accountId);
  if (
    !Number.isSafeInteger(cashAccountId) ||
    cashAccountId <= 0 ||
    !Number.isSafeInteger(contraAccountId) ||
    contraAccountId <= 0
  )
    refuse();
  return { cashAccountId, contraAccountId };
}
function sameNotes(body: CentralPaymentReceiptBody, lockedVoucher: Voucher) {
  return String(body.notes ?? "").trim() === String(lockedVoucher.description ?? "").trim();
}
