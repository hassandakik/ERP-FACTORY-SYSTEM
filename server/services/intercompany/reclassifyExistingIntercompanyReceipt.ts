import Decimal from "decimal.js";
import { and, eq, inArray, or } from "drizzle-orm";
import {
  interCompanyTransfers,
  intercompanyContainerPayments,
  intercompanyRelationshipPolicies,
  ledgerAccounts,
  voucherEntries,
} from "@shared/schema";
import type { Request } from "express";
import { defined } from "@shared/defined";
import { db, type DbTransaction } from "../../db";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { phase9PaymentFollowUpCaptureActive } from "../../edge/paymentOutbox";
import { getActiveCompanyPermissionContext } from "../security/activeCompanyPermissionContext";
import { assertVoucherEditableTx, recordVoucherEditAuditTx } from "../accounting/voucherCorrection";
import { reclassifyVoucherCreditLedgerAccountTx } from "../accounting/replaceVoucherEntriesTx";
import { expectedVoucherVersion } from "../accounting/voucher/voucherEditVersion";
import { ledgerPostingLeafCondition } from "../accounting/postableLedgerAccountPolicy";
import { NormalVoucherMirrorError, type NormalVoucherMatch } from "./normalVoucherMatching";

function refuse(): never {
  throw new NormalVoucherMirrorError(
    "IC_VOUCHER_EDIT",
    "Only the credit account of an existing independent USD receipt may be corrected here. Keep the cash account, amount, dates and notes unchanged.",
    409
  );
}

function money(value: unknown): Decimal {
  try {
    const amount = new Decimal(String(value ?? "0"));
    if (amount.isFinite()) return amount;
  } catch {
    /* invalid submitted amount */
  }
  return refuse();
}

type EditableVoucher = Awaited<ReturnType<typeof assertVoucherEditableTx>>["voucher"];
type ReceiptLine = typeof voucherEntries.$inferSelect;

function assertReclassifyRequest(
  match: NormalVoucherMatch,
  companyId: number,
  role: Parameters<typeof isPrivilegedRole>[0],
  body: Request["body"]
): void {
  if (
    match.role !== "source-receipt" ||
    companyId !== match.sourceCompanyId ||
    !isPrivilegedRole(role) ||
    phase9PaymentFollowUpCaptureActive() ||
    !isUsdLedgerReceiptBody(body)
  )
    refuse();
}

function isUsdLedgerReceiptBody(body: Request["body"]): boolean {
  return !(
    body.intercompanyMirror != null ||
    body.optional === true ||
    body.voucherType !== "Receipt" ||
    body.paymentAccountType !== "ledger" ||
    body.entries?.length !== 1 ||
    body.entries[0]?.accountType !== "ledger" ||
    (body.currency || "USD") !== "USD"
  );
}

function isEditableUsdErpReceipt(voucher: EditableVoucher): boolean {
  return !(
    voucherMutationBlockReason(voucher) ||
    (voucher.sourceModule != null && voucher.sourceModule !== "ERP") ||
    voucher.voucherType !== "Receipt" ||
    voucher.optional ||
    voucher.currency !== "USD"
  );
}

function assertReceiptHeaderUnchanged(voucher: EditableVoucher, body: Request["body"]): void {
  const date = (value: unknown) => (value ? String(value).slice(0, 10) : null);
  if (
    !isEditableUsdErpReceipt(voucher) ||
    date(body.voucherDate) !== date(voucher.voucherDate) ||
    date(body.effectiveDate) !== date(voucher.effectiveDate) ||
    String(body.notes ?? "").trim() !== String(voucher.description ?? "").trim()
  )
    refuse();
}

async function assertNotLinkedTransferTx(tx: DbTransaction, voucherId: number): Promise<void> {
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

async function lockTradePolicyTx(tx: DbTransaction, match: NormalVoucherMatch, companyId: number) {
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
  return policy;
}

function receiptCashAndCreditLines(lines: ReceiptLine[], body: Request["body"], voucher: EditableVoucher) {
  if (
    lines.length !== 2 ||
    lines.some(
      (line) =>
        !line.ledgerAccountId ||
        line.bankAccountId ||
        line.customerId ||
        line.supplierId ||
        line.factorySupplierId ||
        line.employeeId ||
        line.fixedAssetId
    )
  )
    refuse();
  const debit = lines.find((line) => money(line.debitAmount).gt(0) && money(line.creditAmount).isZero());
  const credit = lines.find((line) => money(line.creditAmount).gt(0) && money(line.debitAmount).isZero());
  if (
    !debit ||
    !credit ||
    debit.ledgerAccountId !== Number(body.paymentAccountId) ||
    !money(debit.debitAmount).eq(money(credit.creditAmount)) ||
    !money(credit.creditAmount).eq(money(body.entries[0].amount)) ||
    !money(credit.creditAmount).eq(money(voucher.totalAmount)) ||
    lines.some((line) => line.transactionCurrency && line.transactionCurrency !== "USD")
  )
    refuse();
  return { debit, credit };
}

async function assertReclassifyAccountsTx(
  tx: DbTransaction,
  companyId: number,
  ids: number[],
  cashId: number
): Promise<void> {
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
async function assertNotMappedElsewhereTx(
  tx: DbTransaction,
  companyId: number,
  oldId: number,
  target: number
): Promise<void> {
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

/** Correct an already recorded local receipt, not a new or mirrored transfer.
 * The original cash line and header never change, and no voucher is inserted.
 */
export async function reclassifyExistingIntercompanyReceipt(
  req: Request,
  voucherId: number,
  match: NormalVoucherMatch
) {
  const access = await getActiveCompanyPermissionContext(req);
  const companyId = access.companyId;
  const body = req.body;
  assertReclassifyRequest(match, companyId, access.role, body);

  const result = await db.transaction(async (tx) => {
    const edit = await assertVoucherEditableTx(tx, voucherId, {
      companyId,
      versionCheck: { expectedVersion: expectedVoucherVersion(body), route: "PATCH /api/vouchers/:id/payment-receipt" },
    });
    const voucher = edit.voucher;
    assertReceiptHeaderUnchanged(voucher, body);
    await assertNotLinkedTransferTx(tx, voucherId);
    const policy = await lockTradePolicyTx(tx, match, companyId);
    const target = Number(body.entries[0].accountId);
    if (!policy || target !== policy.sourceReceivableAccountId) refuse();

    const lines = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId)).for("update");
    const { debit, credit } = receiptCashAndCreditLines(lines, body, voucher);
    const oldId = defined(credit.ledgerAccountId, "receipt credit ledger account");
    const cashId = defined(debit.ledgerAccountId, "receipt debit ledger account");
    if (target === cashId || oldId === cashId) refuse();
    const ids = [...new Set([oldId, cashId, target])];
    await assertReclassifyAccountsTx(tx, companyId, ids, cashId);
    await assertNotMappedElsewhereTx(tx, companyId, oldId, target);
    if (oldId === target) return { voucher, entries: lines, whatsapp: { prompt: false } };
    if (
      !(await reclassifyVoucherCreditLedgerAccountTx(tx, {
        companyId,
        voucherId,
        entryId: credit.id,
        previousAccountId: oldId,
        targetAccountId: target,
      }))
    )
      refuse();
    const audit = await recordVoucherEditAuditTx(tx, {
      voucherId,
      before: edit.before,
      actor: { userId: access.userId, username: req.session.username || "unknown", companyId },
      reason: "Reclassify existing independent receipt to linked company receivable (no cash movement)",
      extra: { accountOnly: { new: true }, relationshipId: { new: match.relationshipId } },
    });
    return { voucher, entries: audit.entries, whatsapp: { prompt: false } };
  });
  notifyErpCommitted(
    "ERP_VOUCHER_UPDATED",
    companyId,
    "voucher",
    voucherId,
    access.userId,
    result.voucher.voucherNumber,
    "ERP receipt credit account corrected"
  );
  return result;
}
