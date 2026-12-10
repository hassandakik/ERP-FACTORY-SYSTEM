import { and, eq } from "drizzle-orm";
import { accountingPostingRequests, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { lockVoucherTx, liveReversalOfTx } from "../../accounting/voucherCorrectionHelpers";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../../accounting/voucherCorrectionHelpers";
import { postErpVoucherTx } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { buildExactVoucherReversal } from "../../accounting/voucherReversal";
import { ledgerExactMirrorLine } from "../../accounting/voucher/voucherCorrectionLedgerMirror";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../../accounting/database-posting-dependencies/databasePostingDependencies";
import type { CashAccount } from "../factorySackPaymentContracts";

type Leg = {
  companyId: number;
  side: "factory" | "retail";
  partyId: number;
  ledgerId: number | null;
  cash: CashAccount;
  amount: string;
  paymentId: number;
};
const identity = (l: Leg, reverse: boolean) => {
  const tag = (l.side === "factory" ? "F" : "R") + (reverse ? "R" : "");
  const type = "sack-cash-" + l.side + (reverse ? "-reversal" : "");
  return {
    number: "RETAIL-SACK-CASH-" + tag + "-" + l.paymentId,
    type,
    key: type + ":" + l.paymentId,
  };
};
export async function assertOpenCashDate(tx: DbTransaction, companyId: number, date: string) {
  await assertTransactionCompanyScope(tx, companyId);
  const today = await companyBusinessDate(companyId, tx),
    closed = await companyClosedThroughTx(tx, companyId);
  if (date > today || (closed && date <= closed))
    throw Error("Cash movement date must be in an open period and cannot be in the future");
}
export async function postCashLeg(tx: DbTransaction, l: Leg, date: string, ref: string, userId: string) {
  await assertTransactionCompanyScope(tx, l.companyId);
  const i = identity(l, false),
    factory = l.side === "factory";
  const party = factory
    ? {
        customerId: l.partyId,
        ...(l.ledgerId ? { ledgerAccountId: l.ledgerId } : {}),
      }
    : { supplierId: l.partyId };
  const cash = l.cash.type === "bank" ? { bankAccountId: l.cash.id } : { ledgerAccountId: l.cash.id };
  const p = await postErpVoucherTx(tx, {
    companyId: l.companyId,
    voucherNumber: i.number,
    sourceModule: "Retail",
    voucherType: factory ? "Receipt" : "Payment",
    voucherDate: date,
    currency: "USD",
    exchangeRate: "1",
    description: "Confirmed Factory / Retail transfer " + ref,
    source: { type: i.type, id: l.paymentId },
    actor: { userId, reason: "Post explicitly confirmed paired cash transfer" },
    lines: [
      { ...(factory ? cash : party), debit: l.amount },
      { ...(factory ? party : cash), credit: l.amount },
    ],
  });
  if (p.replayed) throw Error("Unexpected paired payment voucher replay");
  return p.voucher.id;
}
const decimal = (v: unknown) => new MoneyDecimal(String(v ?? 0));

type JournalEvidence = { voucherId: number; date: string; reversalOf: number | null; expectedReversal: number | null };
type Entry = typeof voucherEntries.$inferSelect;
type LockedVoucher = Awaited<ReturnType<typeof lockVoucherTx>>;
function matchesCashVoucher(voucher: LockedVoucher, leg: Leg, expected: JournalEvidence) {
  const posting = identity(leg, expected.reversalOf !== null);
  return (
    !voucher.deletedAt &&
    !voucher.optional &&
    voucher.postedByEngine &&
    voucher.sourceModule === "Retail" &&
    voucher.voucherNumber === posting.number &&
    voucher.voucherType === (leg.side === "factory" ? "Receipt" : "Payment") &&
    voucher.voucherDate === expected.date
  );
}

function matchesCashValue(voucher: LockedVoucher, leg: Leg, expected: JournalEvidence) {
  return (
    voucher.currency === "USD" &&
    decimal(voucher.exchangeRate).eq(1) &&
    decimal(voucher.totalAmount).eq(leg.amount) &&
    voucher.reversalOfVoucherId === expected.reversalOf
  );
}

function matchesConvertedAmounts(entry: Entry) {
  const debit = entry.debitAmount ?? 0,
    credit = entry.creditAmount ?? 0;
  return (
    entry.transactionCurrency === "USD" &&
    decimal(entry.baseDebitAmount).eq(debit) &&
    decimal(entry.baseCreditAmount).eq(credit) &&
    decimal(entry.transactionDebitAmount).eq(debit) &&
    decimal(entry.transactionCreditAmount).eq(credit) &&
    decimal(entry.historicalExchangeRate).eq(1)
  );
}

function correctCashAmount(entry: Entry, debit: boolean, amount: string) {
  return (
    decimal(entry.debitAmount).eq(debit ? amount : "0") &&
    decimal(entry.creditAmount).eq(debit ? "0" : amount) &&
    matchesConvertedAmounts(entry)
  );
}

function matchesCashAccounts(party: Entry, cash: Entry, l: Leg) {
  const factory = l.side === "factory";
  return (
    party !== cash &&
    party.ledgerAccountId === (factory ? l.ledgerId : null) &&
    party.bankAccountId === null &&
    (factory ? party.supplierId : party.customerId) === null &&
    (l.cash.type === "bank" ? cash.ledgerAccountId : cash.bankAccountId) === null
  );
}

function findCashLines(entries: Entry[], l: Leg) {
  const factory = l.side === "factory";
  const party = entries.find((e) => (factory ? e.customerId === l.partyId : e.supplierId === l.partyId));
  const cash = entries.find(
    (e) =>
      e.customerId === null &&
      e.supplierId === null &&
      (l.cash.type === "bank" ? e.bankAccountId === l.cash.id : e.ledgerAccountId === l.cash.id)
  );
  return { party, cash };
}

function matchesCashEntries(entries: Entry[], l: Leg, reversalOf: number | null) {
  const { party, cash } = findCashLines(entries, l);
  if (entries.length !== 2 || !party || !cash || !matchesCashAccounts(party, cash, l)) return false;
  const unrelated = entries.some(
    (e) => e.employeeId !== null || e.factorySupplierId !== null || e.fixedAssetId !== null
  );
  const partyDebit = (l.side !== "factory") !== (reversalOf !== null);
  return !unrelated && correctCashAmount(party, partyDebit, l.amount) && correctCashAmount(cash, !partyDebit, l.amount);
}

export async function assertCashLeg(tx: DbTransaction, l: Leg, evidence: JournalEvidence) {
  const { voucherId, reversalOf, expectedReversal } = evidence;
  await assertTransactionCompanyScope(tx, l.companyId);
  const i = identity(l, reversalOf !== null);
  const [marker] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, l.companyId),
        eq(accountingPostingRequests.idempotencyKey, i.key),
        eq(accountingPostingRequests.sourceType, i.type),
        eq(accountingPostingRequests.sourceId, String(l.paymentId)),
        eq(accountingPostingRequests.voucherId, voucherId)
      )
    )
    .limit(1);
  const voucher = await lockVoucherTx(tx, voucherId, l.companyId);

  if (
    !marker ||
    !matchesCashVoucher(voucher, l, evidence) ||
    !matchesCashValue(voucher, l, evidence) ||
    (await liveReversalOfTx(tx, l.companyId, voucherId)) !== expectedReversal
  ) {
    throw Error("Original paired cash journal or reversal is inconsistent");
  }
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, l.companyId), eq(voucherEntries.voucherId, voucherId)))
    .for("update");

  if (!matchesCashEntries(entries, l, reversalOf))
    throw Error("Paired settlement voucher lines disagree with the actual transfer");
  return { voucher, entries };
}

export async function reverseCashLeg(
  tx: DbTransaction,
  l: Leg,
  {
    originalId,
    originalDate,
    date,
    reason,
    userId,
  }: { originalId: number; originalDate: string; date: string; reason: string; userId: string }
) {
  const original = await assertCashLeg(tx, l, {
      voucherId: originalId,
      date: originalDate,
      reversalOf: null,
      expectedReversal: null,
    }),
    i = identity(l, true);
  const reversed = buildExactVoucherReversal({
    companyId: l.companyId,
    originalVoucherId: originalId,
    original,
    reversalVoucherNumber: i.number,
    reversalDate: date,
    description: "Reverse paired sack payment: " + reason,
  });
  const p = await postBalancedVoucherTx(
    tx,
    {
      voucher: {
        ...reversed.voucher,
        optional: false,
        reversalOfVoucherId: originalId,
      },
      entries: reversed.entries.map(ledgerExactMirrorLine),
      source: {
        sourceType: i.type,
        sourceId: String(l.paymentId),
        idempotencyKey: i.key,
      },
      actor: { userId, reason },
    },
    createDatabasePostingDependencies()
  );
  if (p.replayed) throw Error("Unexpected paired payment reversal replay");
  return p.voucher.id;
}
