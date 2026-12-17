import Decimal from "decimal.js";
import { and, eq, inArray, or } from "drizzle-orm";
import {
  interCompanyTransfers,
  intercompanyContainerPayments,
  intercompanyRelationshipPolicies,
  ledgerAccounts,
  voucherEntries,
  type VoucherEntry,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { assertVoucherEditableTx, recordVoucherEditAuditTx } from "../accounting/voucherCorrection";
import { expectedVoucherVersion } from "../accounting/voucher/voucherEditVersion";
import { ledgerPostingLeafCondition } from "../accounting/postableLedgerAccountPolicy";
import { NormalVoucherMirrorError, type NormalVoucherMatch } from "./normalVoucherMatching";

export function refuseReceiptReclassification(): never {
  throw new NormalVoucherMirrorError(
    "IC_VOUCHER_EDIT",
    "Only the credit account of an existing independent USD receipt may be corrected here. Keep the cash account, amount, dates and notes unchanged.",
    409
  );
}
const refuse: () => never = refuseReceiptReclassification;

function money(value: unknown): Decimal {
  try {
    const amount = new Decimal(String(value ?? "0"));
    if (amount.isFinite()) return amount;
  } catch {
    /* invalid submitted amount */
  }
  return refuse();
}

/** The submitted receipt fields the correction compares against the stored voucher. */
export interface ReceiptReclassificationBody {
  voucherDate?: unknown;
  effectiveDate?: unknown;
  notes?: unknown;
  paymentAccountId?: unknown;
  expectedVersion?: unknown;
  entries: { accountId?: unknown; amount?: unknown }[];
}

export interface ReceiptReclassification {
  voucherId: number;
  companyId: number;
  match: NormalVoucherMatch;
  body: ReceiptReclassificationBody;
  actor: { userId: string; username: string };
}

type EditableVoucher = Awaited<ReturnType<typeof assertVoucherEditableTx>>["voucher"];

const day = (value: unknown) => (value ? String(value).slice(0, 10) : null);

const isEditableErpUsdReceipt = (voucher: EditableVoucher) =>
  !voucherMutationBlockReason(voucher) &&
  (voucher.sourceModule == null || voucher.sourceModule === "ERP") &&
  voucher.voucherType === "Receipt" &&
  !voucher.optional &&
  voucher.currency === "USD";

const headerFieldsUnchanged = (voucher: EditableVoucher, body: ReceiptReclassificationBody) =>
  day(body.voucherDate) === day(voucher.voucherDate) &&
  day(body.effectiveDate) === day(voucher.effectiveDate) &&
  String(body.notes ?? "").trim() === String(voucher.description ?? "").trim();

function assertHeaderUnchanged(voucher: EditableVoucher, body: ReceiptReclassificationBody) {
  if (!isEditableErpUsdReceipt(voucher) || !headerFieldsUnchanged(voucher, body)) refuse();
}

async function assertNotLinkedTransfer(tx: DbTransaction, voucherId: number) {
  const [transfer] = await tx
    .select({ id: interCompanyTransfers.id })
    .from(interCompanyTransfers)
    .where(or(eq(interCompanyTransfers.fromVoucherId, voucherId), eq(interCompanyTransfers.toVoucherId, voucherId)))
    .limit(1);
  const [paired] = await tx
    .select({ id: intercompanyContainerPayments.id })
    .from(intercompanyContainerPayments)
    .where(
      or(
        eq(intercompanyContainerPayments.sourceReceiptVoucherId, voucherId),
        eq(intercompanyContainerPayments.destinationPaymentVoucherId, voucherId)
      )
    )
    .limit(1);
  if (transfer || paired) refuse();
}

/** Locks the enabled container-trade policy and returns the mapped receivable it requires. */
async function lockTradeReceivable(tx: DbTransaction, companyId: number, match: NormalVoucherMatch) {
  const [policy] = await tx
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(
      and(
        eq(intercompanyRelationshipPolicies.id, match.relationshipId),
        eq(intercompanyRelationshipPolicies.sourceCompanyId, companyId),
        eq(intercompanyRelationshipPolicies.destinationCompanyId, match.destinationCompanyId),
        eq(intercompanyRelationshipPolicies.relationshipType, "container_trade"),
        eq(intercompanyRelationshipPolicies.tradeEnabled, true)
      )
    )
    .for("update");
  return policy?.sourceReceivableAccountId;
}

const isPlainLedgerLine = (line: VoucherEntry) =>
  Boolean(line.ledgerAccountId) &&
  !line.bankAccountId &&
  !line.customerId &&
  !line.supplierId &&
  !line.factorySupplierId &&
  !line.employeeId &&
  !line.fixedAssetId;

/** The cash debit is the submitted payment account and both legs equal the submitted and stored amount. */
const receiptLegsMatch = (
  debit: VoucherEntry,
  credit: VoucherEntry,
  body: ReceiptReclassificationBody,
  voucher: EditableVoucher
) =>
  debit.ledgerAccountId === Number(body.paymentAccountId) &&
  money(debit.debitAmount).eq(money(credit.creditAmount)) &&
  money(credit.creditAmount).eq(money(body.entries[0].amount)) &&
  money(credit.creditAmount).eq(money(voucher.totalAmount));

/** Locks the two plain USD ledger lines and returns the cash debit and the credit to correct. */
async function lockReceiptLines(
  tx: DbTransaction,
  voucherId: number,
  body: ReceiptReclassificationBody,
  voucher: EditableVoucher
) {
  const lines = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId)).for("update");
  if (lines.length !== 2 || !lines.every(isPlainLedgerLine)) refuse();
  const debit = lines.find((line) => money(line.debitAmount).gt(0) && money(line.creditAmount).isZero());
  const credit = lines.find((line) => money(line.creditAmount).gt(0) && money(line.debitAmount).isZero());
  if (
    !debit ||
    !credit ||
    !receiptLegsMatch(debit, credit, body, voucher) ||
    lines.some((line) => line.transactionCurrency && line.transactionCurrency !== "USD")
  )
    refuse();
  return { lines, credit, oldId: credit.ledgerAccountId ?? refuse(), cashId: debit.ledgerAccountId ?? refuse() };
}

async function assertPostingAccounts(tx: DbTransaction, companyId: number, ids: number[], cashId: number) {
  const accounts = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        inArray(ledgerAccounts.id, ids),
        eq(ledgerAccounts.active, true),
        ledgerPostingLeafCondition(companyId)
      )
    );
  if (
    accounts.length !== ids.length ||
    accounts.some((account) => account.deletedAt) ||
    accounts.find((account) => account.id === cashId)?.accountType !== "Cash" ||
    accounts.some((account) => account.id !== cashId && ["Cash", "Bank"].includes(account.accountType))
  )
    refuse();
}

// Do not move an already mapped receipt between different relationships.
async function assertNotMappedElsewhere(tx: DbTransaction, companyId: number, oldId: number, target: number) {
  const [oldMapping] = await tx
    .select({ id: intercompanyRelationshipPolicies.id })
    .from(intercompanyRelationshipPolicies)
    .where(
      and(
        eq(intercompanyRelationshipPolicies.sourceCompanyId, companyId),
        eq(intercompanyRelationshipPolicies.sourceReceivableAccountId, oldId)
      )
    )
    .limit(1);
  if (oldMapping && oldId !== target) refuse();
}

async function reclassifyReceiptTx(tx: DbTransaction, input: ReceiptReclassification) {
  const { voucherId, companyId, match, body } = input;
  const edit = await assertVoucherEditableTx(tx, voucherId, {
    companyId,
    versionCheck: { expectedVersion: expectedVoucherVersion(body), route: "PATCH /api/vouchers/:id/payment-receipt" },
  });
  const voucher = edit.voucher;
  assertHeaderUnchanged(voucher, body);
  await assertNotLinkedTransfer(tx, voucherId);
  const receivableId = await lockTradeReceivable(tx, companyId, match);
  const target = Number(body.entries[0].accountId);
  if (receivableId === undefined || target !== receivableId) refuse();
  const { lines, credit, oldId, cashId } = await lockReceiptLines(tx, voucherId, body, voucher);
  if (target === cashId || oldId === cashId) refuse();
  await assertPostingAccounts(tx, companyId, [...new Set([oldId, cashId, target])], cashId);
  await assertNotMappedElsewhere(tx, companyId, oldId, target);
  if (oldId === target) return { voucher, entries: lines, whatsapp: { prompt: false } };
  await tx
    .update(voucherEntries)
    .set({ ledgerAccountId: target })
    .where(and(eq(voucherEntries.id, credit.id), eq(voucherEntries.voucherId, voucherId)));
  const audit = await recordVoucherEditAuditTx(tx, {
    voucherId,
    before: edit.before,
    actor: { ...input.actor, companyId },
    reason: "Reclassify existing independent receipt to linked company receivable (no cash movement)",
    extra: { accountOnly: { new: true }, relationshipId: { new: match.relationshipId } },
  });
  return { voucher, entries: audit.entries, whatsapp: { prompt: false } };
}

/**
 * Corrects only the credit account of an already recorded independent USD
 * receipt to the relationship's mapped receivable, in one transaction. The
 * cash line and header never change, and no voucher is inserted.
 */
export function reclassifyExistingReceipt(input: ReceiptReclassification) {
  return db.transaction((tx) => reclassifyReceiptTx(tx, input));
}
