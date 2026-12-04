import { and, eq } from "drizzle-orm";
import { accountingPostingRequests, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import {
  lockVoucherTx,
  liveReversalOfTx,
} from "../accounting/voucherCorrectionHelpers";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../accounting/voucherCorrectionHelpers";
import { postErpVoucherTx } from "../accounting/erpVoucherPosting";
import { buildExactVoucherReversal } from "../accounting/voucherReversal";
import { ledgerExactMirrorLine } from "../accounting/voucherCorrectionLedgerMirror";
import { postBalancedVoucherTx } from "../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../accounting/databasePostingDependencies";
import type { CashAccount } from "./factorySackPaymentContracts";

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
export async function assertOpenCashDate(
  tx: DbTransaction,
  companyId: number,
  date: string,
) {
  await assertTransactionCompanyScope(tx, companyId);
  const today = await companyBusinessDate(companyId, tx),
    closed = await companyClosedThroughTx(tx, companyId);
  if (date > today || (closed && date <= closed))
    throw Error(
      "Cash movement date must be in an open period and cannot be in the future",
    );
}
export async function postCashLeg(
  tx: DbTransaction,
  l: Leg,
  date: string,
  ref: string,
  userId: string,
) {
  await assertTransactionCompanyScope(tx, l.companyId);
  const i = identity(l, false),
    factory = l.side === "factory";
  const party = factory
    ? {
        customerId: l.partyId,
        ...(l.ledgerId ? { ledgerAccountId: l.ledgerId } : {}),
      }
    : { supplierId: l.partyId };
  const cash =
    l.cash.type === "bank"
      ? { bankAccountId: l.cash.id }
      : { ledgerAccountId: l.cash.id };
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
export async function assertCashLeg(
  tx: DbTransaction,
  l: Leg,
  voucherId: number,
  date: string,
  reversalOf: number | null,
  expectedReversal: number | null,
) {
  await assertTransactionCompanyScope(tx, l.companyId);
  const i = identity(l, reversalOf !== null),
    factory = l.side === "factory";
  const [marker] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, l.companyId),
        eq(accountingPostingRequests.idempotencyKey, i.key),
        eq(accountingPostingRequests.sourceType, i.type),
        eq(accountingPostingRequests.sourceId, String(l.paymentId)),
        eq(accountingPostingRequests.voucherId, voucherId),
      ),
    )
    .limit(1);
  const voucher = await lockVoucherTx(tx, voucherId, l.companyId);
  if (
    !marker ||
    voucher.deletedAt ||
    voucher.optional ||
    !voucher.postedByEngine ||
    voucher.sourceModule !== "Retail" ||
    voucher.voucherNumber !== i.number ||
    voucher.voucherType !== (factory ? "Receipt" : "Payment") ||
    voucher.voucherDate !== date ||
    voucher.currency !== "USD" ||
    !decimal(voucher.exchangeRate).eq(1) ||
    !decimal(voucher.totalAmount).eq(l.amount) ||
    voucher.reversalOfVoucherId !== reversalOf ||
    (await liveReversalOfTx(tx, l.companyId, voucherId)) !== expectedReversal
  )
    throw Error("Original paired cash journal or reversal is inconsistent");
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(
      and(
        eq(voucherEntries.companyId, l.companyId),
        eq(voucherEntries.voucherId, voucherId),
      ),
    )
    .for("update");
  const party = entries.find((e) =>
    factory ? e.customerId === l.partyId : e.supplierId === l.partyId,
  );
  const cash = entries.find(
    (e) =>
      e.customerId === null &&
      e.supplierId === null &&
      (l.cash.type === "bank"
        ? e.bankAccountId === l.cash.id
        : e.ledgerAccountId === l.cash.id),
  );
  const correct = (e: (typeof entries)[number], debit: boolean) =>
    decimal(e.debitAmount).eq(debit ? l.amount : "0") &&
    decimal(e.creditAmount).eq(debit ? "0" : l.amount) &&
    e.transactionCurrency === "USD" &&
    decimal(e.baseDebitAmount).eq(e.debitAmount ?? 0) &&
    decimal(e.baseCreditAmount).eq(e.creditAmount ?? 0) &&
    decimal(e.transactionDebitAmount).eq(e.debitAmount ?? 0) &&
    decimal(e.transactionCreditAmount).eq(e.creditAmount ?? 0) &&
    decimal(e.historicalExchangeRate).eq(1);
  const partyDebit = !factory !== (reversalOf !== null);
  if (
    entries.length !== 2 ||
    !party ||
    !cash ||
    party === cash ||
    party.ledgerAccountId !== (factory ? l.ledgerId : null) ||
    party.bankAccountId !== null ||
    (factory ? party.supplierId : party.customerId) !== null ||
    (l.cash.type === "bank" ? cash.ledgerAccountId : cash.bankAccountId) !==
      null ||
    entries.some(
      (e) =>
        e.employeeId !== null ||
        e.factorySupplierId !== null ||
        e.fixedAssetId !== null,
    ) ||
    !correct(party, partyDebit) ||
    !correct(cash, !partyDebit)
  )
    throw Error(
      "Paired settlement voucher lines disagree with the actual transfer",
    );
  return { voucher, entries };
}
export async function reverseCashLeg(
  tx: DbTransaction,
  l: Leg,
  originalId: number,
  originalDate: string,
  date: string,
  reason: string,
  userId: string,
) {
  const original = await assertCashLeg(
      tx,
      l,
      originalId,
      originalDate,
      null,
      null,
    ),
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
    createDatabasePostingDependencies(),
  );
  if (p.replayed) throw Error("Unexpected paired payment reversal replay");
  return p.voucher.id;
}
