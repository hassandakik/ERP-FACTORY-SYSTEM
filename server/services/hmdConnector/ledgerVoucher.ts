import { SecurityFault } from "hmd-system-connector/security";
import { EXACT_VOUCHER_REVERSAL_SOURCE } from "../accounting/shared/exactVoucherReversalIdentity";
import { and, eq, inArray, like } from "drizzle-orm";
import Decimal from "decimal.js";
import { vouchers, voucherEntries, ledgerAccounts, customers, auditLog } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { readConnectorVoucher as readUsd } from "../accounting/connectorAccountingReadService";
import type { PostingLine } from "./accountingMutationSupport";

const Exact = Decimal.clone({ precision: 80 });
type Entry = typeof voucherEntries.$inferSelect;

function amount(value: string | null) {
  if (value === null) throw new SecurityFault("invalid_request");
  const n = new Exact(value);
  if (!n.isFinite() || n.isNegative() || n.decimalPlaces() > 6) throw new SecurityFault("invalid_request");
  return n;
}
function ledgerTarget(row: Entry, currency: string, rate: Decimal) {
  const targetId = row.ledgerAccountId;
  if (
    !targetId ||
    [row.customerId, row.supplierId, row.bankAccountId, row.employeeId, row.fixedAssetId, row.factorySupplierId].some(
      (id) => id !== null
    ) ||
    row.transactionCurrency !== currency ||
    row.rateConvention !== "TRANSACTION_PER_BASE" ||
    !amount(row.historicalExchangeRate).eq(rate)
  )
    throw new SecurityFault("invalid_request");
  return targetId;
}
function leg(row: Entry, currency: string, rate: Decimal): PostingLine {
  const targetId = ledgerTarget(row, currency, rate);
  const dr = amount(row.transactionDebitAmount),
    cr = amount(row.transactionCreditAmount);
  if (dr.gt(0) === cr.gt(0) || dr.dp() > 2 || cr.dp() > 2) throw new SecurityFault("invalid_request");
  checkBase(dr, row.baseDebitAmount, row.debitAmount, rate);
  checkBase(cr, row.baseCreditAmount, row.creditAmount, rate);
  return {
    targetKind: "ledger",
    targetId,
    side: dr.gt(0) ? "debit" : "credit",
    amount: dr.plus(cr).toFixed(2),
    narration: row.narration ?? "",
  };
}
function checkBase(native: Decimal, base: string | null, booked: string | null, rate: Decimal) {
  const calculated = native.div(rate).toDP(6);
  if (!calculated.eq(amount(base)) || !calculated.toDP(2).eq(amount(booked)) || (native.gt(0) && calculated.isZero()))
    throw new SecurityFault("invalid_request");
}
async function assertLedgers(tx: DbTransaction, c: number, lines: PostingLine[]) {
  const ids = [...new Set(lines.map((l) => l.targetId))];
  const owned = await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, c), inArray(ledgerAccounts.id, ids)));
  const linked = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.companyId, c), inArray(customers.ledgerAccountId, ids)))
    .limit(1);
  if (owned.length !== ids.length || linked.length) throw new SecurityFault("access_denied");
}
export async function readConnectorVoucher(tx: DbTransaction, companyId: number, voucherId: number) {
  const [v] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)));
  const [audit] = await tx
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.companyId, companyId),
        eq(auditLog.recordId, voucherId),
        eq(auditLog.tableName, "accounting_postings"),
        like(auditLog.recordIdentifier, EXACT_VOUCHER_REVERSAL_SOURCE + ":%")
      )
    )
    .limit(1);
  if (!v || v.currency === "USD") {
    const usd = await readUsd(tx, companyId, voucherId);
    return { ...usd, isReversal: usd.isReversal || Boolean(audit) };
  }
  return foreignLedger(tx, v, companyId, voucherId, Boolean(audit));
}
function header(v: typeof vouchers.$inferSelect) {
  const { currency, voucherType } = v;
  if (
    !currency ||
    !["ZMW", "CDF", "CFA", "EUR", "AUD"].includes(currency) ||
    v.optional !== false ||
    v.deletedAt ||
    (v.sourceModule ?? "ERP") !== "ERP" ||
    !["Journal", "Payment", "Receipt"].includes(voucherType)
  )
    throw new SecurityFault("invalid_request");
  return { currency, voucherType };
}
async function foreignLedger(
  tx: DbTransaction,
  v: typeof vouchers.$inferSelect,
  companyId: number,
  voucherId: number,
  audit: boolean
) {
  const { currency, voucherType } = header(v);
  const rate = amount(v.exchangeRate);
  if (!rate.gt(0)) throw new SecurityFault("invalid_request");
  const rows = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)))
    .orderBy(voucherEntries.id)
    .limit(101);
  if (rows.length < 2 || rows.length > 100) throw new SecurityFault("invalid_request");
  const lines = rows.map((row) => leg(row, currency, rate));
  await assertLedgers(tx, companyId, lines);
  const { total, base } = checkTotals(rows, v.totalAmount);
  return {
    companyId,
    voucherId,
    voucherType,
    businessDate: v.voucherDate,
    currency,
    status: "posted" as const,
    isReversal: v.reversalOfVoucherId !== null || Boolean(audit),
    sourceModule: "ERP" as const,
    effectiveDate: v.effectiveDate ?? v.voucherDate,
    total: total.toFixed(2),
    lines,
    baseTotal: base.toFixed(6),
    exchangeRate: rate.toFixed(),
  };
}

function checkTotals(rows: Entry[], booked: string) {
  const sum = (field: "transactionDebitAmount" | "transactionCreditAmount" | "baseDebitAmount" | "baseCreditAmount") =>
    rows.reduce((n, row) => n.plus(amount(row[field])), new Exact(0));
  const total = sum("transactionDebitAmount"),
    base = sum("baseDebitAmount");
  if (
    !total.eq(sum("transactionCreditAmount")) ||
    !base.eq(sum("baseCreditAmount")) ||
    !base.toDP(2).eq(amount(booked))
  )
    throw new SecurityFault("invalid_request");
  return { total, base };
}

// Only called after locking the Factory journal and its complete entry set.
export async function factoryJournalAmounts(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  count: number,
  reverse: boolean
) {
  const [v] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)));
  const currency = factoryCurrency(v);
  const rate = amount(v.exchangeRate);
  if (!rate.gt(0)) throw new SecurityFault("invalid_request");
  const rows = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)))
    .orderBy(voucherEntries.id)
    .for("share");
  if (rows.length !== count || count < 2 || count > 250) throw new SecurityFault("invalid_request");
  await assertLedgers(
    tx,
    companyId,
    rows.map((r) => leg(r, currency, rate))
  );
  const { total, base } = checkTotals(rows, v.totalAmount);
  const lines = rows.map((r) => ({
    accountId: ledgerTarget(r, currency, rate),
    debit: amount(reverse ? r.creditAmount : r.debitAmount).toString(),
    credit: amount(reverse ? r.debitAmount : r.creditAmount).toString(),
    nativeDebit: amount(reverse ? r.transactionCreditAmount : r.transactionDebitAmount).toString(),
    nativeCredit: amount(reverse ? r.transactionDebitAmount : r.transactionCreditAmount).toString(),
    baseDebit: amount(reverse ? r.baseCreditAmount : r.baseDebitAmount).toString(),
    baseCredit: amount(reverse ? r.baseDebitAmount : r.baseCreditAmount).toString(),
  }));
  return { currency, exchangeRate: rate.toString(), nativeTotal: total.toFixed(2), baseTotal: base.toFixed(6), lines };
}
function factoryCurrency(v: typeof vouchers.$inferSelect | undefined) {
  if (
    !v ||
    v.sourceModule !== "FACTORY" ||
    v.voucherType !== "Journal" ||
    v.optional !== false ||
    v.deletedAt ||
    !v.currency ||
    !["ZMW", "CDF", "CFA", "EUR", "AUD"].includes(v.currency)
  )
    throw new SecurityFault("invalid_request");
  return v.currency;
}
