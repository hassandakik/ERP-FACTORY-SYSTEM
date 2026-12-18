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
import { db } from "../../db";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { phase9PaymentFollowUpCaptureActive } from "../../edge/paymentOutbox";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { assertVoucherEditableTx, recordVoucherEditAuditTx } from "../../services/accounting/voucherCorrection";
import { expectedVoucherVersion } from "../../services/accounting/voucher/voucherEditVersion";
import { ledgerPostingLeafCondition } from "../../services/accounting/postableLedgerAccountPolicy";
import { NormalVoucherMirrorError, type NormalVoucherMatch } from "../../services/intercompany/normalVoucherMatching";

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
  if (
    match.role !== "source-receipt" ||
    companyId !== match.sourceCompanyId ||
    !isPrivilegedRole(access.role) ||
    phase9PaymentFollowUpCaptureActive() ||
    body.intercompanyMirror != null ||
    body.optional === true ||
    body.voucherType !== "Receipt" ||
    body.paymentAccountType !== "ledger" ||
    body.entries?.length !== 1 ||
    body.entries[0]?.accountType !== "ledger" ||
    (body.currency || "USD") !== "USD"
  )
    refuse();
  const result = await db.transaction(async (tx) => {
    const edit = await assertVoucherEditableTx(tx, voucherId, {
      companyId,
      versionCheck: { expectedVersion: expectedVoucherVersion(body), route: "PATCH /api/vouchers/:id/payment-receipt" },
    });
    const voucher = edit.voucher;
    const date = (value: unknown) => (value ? String(value).slice(0, 10) : null);
    const hasBlockedReceiptChanges = () => voucherMutationBlockReason(voucher) ||
      (voucher.sourceModule != null && voucher.sourceModule !== "ERP") ||
      voucher.voucherType !== "Receipt" ||
      voucher.optional ||
      voucher.currency !== "USD" ||
      date(body.voucherDate) !== date(voucher.voucherDate) ||
      date(body.effectiveDate) !== date(voucher.effectiveDate);
    if (
      hasBlockedReceiptChanges() ||
      String(body.notes ?? "").trim() !== String(voucher.description ?? "").trim()
    )
      refuse();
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
    const target = Number(body.entries[0].accountId);
    if (!policy || target !== policy.sourceReceivableAccountId) refuse();
    const lines = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId)).for("update");
    const readReceiptAccounts = () => {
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
      if (!debit?.ledgerAccountId || !credit?.ledgerAccountId) refuse();
      const mismatchedPayment = () =>
        debit.ledgerAccountId !== Number(body.paymentAccountId) ||
        !money(debit.debitAmount).eq(money(credit.creditAmount)) ||
        !money(credit.creditAmount).eq(money(body.entries[0].amount)) ||
        !money(credit.creditAmount).eq(money(voucher.totalAmount)) ||
        lines.some((line) => line.transactionCurrency && line.transactionCurrency !== "USD");
      if (mismatchedPayment()) refuse();
      const oldId = credit.ledgerAccountId;
      const cashId = debit.ledgerAccountId;
      return { oldId, cashId, credit };
    };
    const { oldId, cashId, credit } = readReceiptAccounts();
    if (target === cashId || oldId === cashId) refuse();
    const ids = [...new Set([oldId, cashId, target])];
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
    const hasInvalidPostingAccounts = () => accounts.length !== ids.length ||
      accounts.some((account) => account.deletedAt) ||
      accounts.find((account) => account.id === cashId)?.accountType !== "Cash" ||
      accounts.some((account) => account.id !== cashId && ["Cash", "Bank"].includes(account.accountType));
    if (hasInvalidPostingAccounts())
      refuse();
    // Do not move an already mapped receipt between different relationships.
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
    if (oldId === target) return { voucher, entries: lines, whatsapp: { prompt: false } };
    await tx
      .update(voucherEntries)
      .set({ ledgerAccountId: target })
      .where(and(eq(voucherEntries.id, credit.id), eq(voucherEntries.voucherId, voucherId)));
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
