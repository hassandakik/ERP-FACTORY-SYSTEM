import { eq, and } from "drizzle-orm";
import Decimal from "decimal.js";
import { vouchers, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../db";
import type { PostingEffect } from "./accountingMutationSupport";

// Verify both currency representations before committing the approved receipt.
export async function verifyForeignPosting(tx: DbTransaction, c: number, id: number, e: PostingEffect) {
  const [v] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, c), eq(vouchers.id, id)));
  if (
    !e.exchangeRate ||
    !e.baseTotal ||
    !v ||
    v.optional ||
    v.deletedAt ||
    v.reversalOfVoucherId !== null ||
    (v.sourceModule ?? "ERP") !== "ERP" ||
    v.voucherType !== e.voucherType ||
    v.currency !== e.currency ||
    v.voucherDate !== e.businessDate ||
    (v.effectiveDate ?? v.voucherDate) !== e.effectiveDate ||
    !v.exchangeRate ||
    !new Decimal(v.exchangeRate).eq(e.exchangeRate) ||
    !new Decimal(v.totalAmount).eq(new Decimal(e.baseTotal).toDecimalPlaces(2))
  )
    throw Error("Foreign voucher mismatch");
  const rows = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, c), eq(voucherEntries.voucherId, id)))
    .orderBy(voucherEntries.id)
    .limit(3);
  if (rows.length !== 2 || e.lines.length !== 2) throw Error("Foreign voucher leg count mismatch");
  for (const [i, row] of rows.entries()) {
    const line = e.lines[i],
      dr = line.side === "debit";
    verifyTarget(row, line, e.exchangeRate, e.currency);
    verifyAmounts(row, line, dr, e.baseTotal);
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
    row.transactionCurrency !== currency ||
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
  if (
    !matches(row.transactionDebitAmount, dr ? line.amount : 0) ||
    !matches(row.transactionCreditAmount, dr ? 0 : line.amount) ||
    !matches(row.baseDebitAmount, dr ? base : 0) ||
    !matches(row.baseCreditAmount, dr ? 0 : base) ||
    !matches(row.debitAmount, dr ? base.toDecimalPlaces(2) : 0) ||
    !matches(row.creditAmount, dr ? 0 : base.toDecimalPlaces(2))
  )
    throw Error("Foreign voucher amount mismatch");
}
