import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { eq, and } from "drizzle-orm";
import Decimal from "decimal.js";
import { normalizeVoucherEntryAmounts } from "../accounting/currencyAmounts";
import { vouchers, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../db";
import type { PostingEffect } from "./accountingMutationSupport";

// Verify both currency representations before committing the approved receipt.
export async function verifyForeignPosting(tx: DbTransaction, c: number, id: number, e: PostingEffect) {
  const [v] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, c), eq(vouchers.id, id)));
  const { rate, base } = verifyHeader(v, e);
  const rows = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, c), eq(voucherEntries.voucherId, id)))
    .orderBy(voucherEntries.id)
    .limit(101);
  if (rows.length !== e.lines.length || rows.length < 2 || rows.length > 100)
    throw Error("Foreign voucher leg count mismatch");
  for (const [i, row] of rows.entries()) {
    const line = e.lines[i],
      dr = line.side === "debit";
    verifyTarget(row, line, rate, e.currency);
    verifyAmounts(row, line, dr, e.voucherType === "Journal" ? journalBase(line, e.currency, rate) : base);
  }
  return e;
}

type Entry = typeof voucherEntries.$inferSelect;
type Line = PostingEffect["lines"][number];
function verifyTarget(row: Entry, line: Line, rate: string, currency: string) {
  const ids = {
    ledger: row.ledgerAccountId,
    customer: row.customerId,
    supplier: row.supplierId,
    bank: row.bankAccountId,
  };
  if (
    ids[line.targetKind] !== line.targetId ||
    row.transactionCurrency !== normalizeAccountingCurrencyAlias(currency) ||
    row.rateConvention !== "TRANSACTION_PER_BASE" ||
    !row.historicalExchangeRate ||
    !new Decimal(row.historicalExchangeRate).eq(rate) ||
    (row.narration ?? "") !== line.narration
  )
    throw Error("Foreign voucher target mismatch");
}
function verifyAmounts(row: Entry, line: Line, dr: boolean, baseTotal: string) {
  const base = new Decimal(baseTotal);
  const matches = (s: string | null, expected: Decimal.Value) => s !== null && new Decimal(s).eq(expected);
  const matchesSide = (debit: string | null, credit: string | null, value: Decimal.Value) =>
    matches(debit, dr ? value : 0) && matches(credit, dr ? 0 : value);
  if (
    !matchesSide(row.transactionDebitAmount, row.transactionCreditAmount, line.amount) ||
    !matchesSide(row.baseDebitAmount, row.baseCreditAmount, base) ||
    !matchesSide(row.debitAmount, row.creditAmount, base.toDecimalPlaces(2))
  )
    throw Error("Foreign voucher amount mismatch");
}

function verifyHeader(v: typeof vouchers.$inferSelect, e: PostingEffect) {
  if (
    !e.exchangeRate ||
    !e.baseTotal ||
    !v ||
    !matchesVoucher(v, e) ||
    !v.exchangeRate ||
    !new Decimal(v.exchangeRate).eq(e.exchangeRate) ||
    !new Decimal(v.totalAmount).eq(new Decimal(e.baseTotal).toDecimalPlaces(2))
  )
    throw Error("Foreign voucher mismatch");

  return { rate: e.exchangeRate, base: e.baseTotal };
}
function matchesVoucher(v: typeof vouchers.$inferSelect, e: PostingEffect) {
  return !(
    v.optional ||
    v.deletedAt ||
    v.reversalOfVoucherId !== null ||
    (v.sourceModule ?? "ERP") !== "ERP" ||
    v.voucherType !== e.voucherType ||
    v.currency !== normalizeAccountingCurrencyAlias(e.currency) ||
    v.voucherDate !== e.businessDate ||
    (v.effectiveDate ?? v.voucherDate) !== e.effectiveDate
  );
}

function journalBase(line: Line, currency: string, rate: string) {
  const leg = normalizeVoucherEntryAmounts({
    transactionCurrency: currency,
    baseCurrency: "USD",
    transactionDebitAmount: line.amount,
    transactionCreditAmount: "0",
    historicalRate: rate,
  });
  return leg.baseDebitAmount;
}
