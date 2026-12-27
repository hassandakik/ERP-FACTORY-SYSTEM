/**
 * One edit of an active (posted, non-optional) Journal on the caller's
 * transaction: the one way the live route (PATCH /api/vouchers/:id/journal,
 * updateActiveJournal.ts) and the replay of a Journal edited offline on a PC
 * (server/edge/journalEditApply.ts) change a journal. The voucher is
 * locked, the correction policy applied (open period, not reversed), the lines
 * reposted with employee balances, rounding, the audit snapshot, the order
 * charge and (when there is one) the intercompany counterpart.
 */
import { and, eq, sql } from "drizzle-orm";
import { voucherEntries, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { applyEmployeeBalanceDeltasTx } from "../../services/accounting/employeeBalancePosting";
import type { buildManualJournalPostingRequest } from "../../services/accounting/manualJournalPosting";
import { assertVoucherEditableTx, recordVoucherEditAuditTx } from "../../services/accounting/voucherCorrection";
import { rebalanceVoucherRoundingTx } from "../../services/accounting/engineRounding";
import { replaceVoucherEntriesTx } from "../../services/accounting/replaceVoucherEntriesTx";
import {
  syncIntercompanyCounterpartTx,
  type findIntercompanyCounterpart,
} from "../../services/vouchers/intercompanyCounterpartRescale";
import { postingDependencies, syncJournalToOrderChargeTx } from "./syncJournalToOrderChargeTx";

export interface ActiveJournalEdit {
  companyId: number;
  voucherId: number;
  built: ReturnType<typeof buildManualJournalPostingRequest>;
  counterpart: Awaited<ReturnType<typeof findIntercompanyCounterpart>>;
  actor: { userId: string | null | undefined; username: string | null | undefined };
  /** The version the editor loaded (voucherEditVersion.ts); omitted by replays. */
  versionCheck?: { expectedVersion: string | undefined; route: string };
}

export async function updateActiveJournalTx(
  tx: DbTransaction,
  { companyId, voucherId, built, counterpart, actor, versionCheck }: ActiveJournalEdit
) {
  await tx.execute(sql`
  SELECT id FROM vouchers
  WHERE id = ${voucherId} AND company_id = ${companyId}
  FOR UPDATE
`);

  const [lockedVoucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .limit(1);
  if (!lockedVoucher || lockedVoucher.deletedAt) {
    throw new Error("Voucher not found or already deleted");
  }
  if (lockedVoucher.optional) {
    throw new Error("Optional journal transitions must use the compatibility route");
  }
  // Phase 22 A (correction policy): open period only (409
  // VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD otherwise); a reversed journal is not edited.
  const editContext = await assertVoucherEditableTx(tx, voucherId, {
    companyId,
    newVoucherDate: built.request.voucher.voucherDate,
    newEffectiveDate: built.request.voucher.effectiveDate ?? null,
    versionCheck,
  });

  const oldEntries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));

  await postingDependencies.ownership.validateVoucherOwnership({
    tx,
    companyId,
    voucher: built.request.voucher,
    entries: built.request.entries,
  });

  await applyEmployeeBalanceDeltasTx({
    tx,
    companyId,
    entries: oldEntries,
    direction: "reverse",
    missingEmployeeBehavior: "skip",
  });

  const [updatedVoucher] = await tx
    .update(vouchers)
    .set({
      voucherDate: built.request.voucher.voucherDate,
      description: built.request.voucher.description ?? null,
      totalAmount: built.request.voucher.totalAmount,
      optional: false,
      currency: built.request.voucher.currency ?? "USD",
      exchangeRate: built.request.voucher.exchangeRate ?? null,
      effectiveDate: built.request.voucher.effectiveDate ?? null,
    })
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .returning();

  // Only changed lines are rewritten, so an untouched protected line stays put.
  const insertedEntries = await replaceVoucherEntriesTx(tx, voucherId, built.request.entries);

  await applyEmployeeBalanceDeltasTx({
    tx,
    companyId,
    entries: insertedEntries,
    direction: "apply",
    missingEmployeeBehavior: "throw",
  });

  // Phase 22 A (D3): an engine journal balances exactly; the rounding
  // remainder of the new lines goes to its ROUNDING line.
  await rebalanceVoucherRoundingTx(tx, { companyId, voucherId });

  // Wave 12 / phase 22 A: full before/after snapshot in this transaction; a
  // failed audit write refuses the edit.
  const audited = await recordVoucherEditAuditTx(tx, {
    voucherId,
    before: editContext.before,
    actor: { userId: actor.userId, username: actor.username, companyId },
    reason: "Manual journal update",
  });
  const createdEntries = audited.entries;

  await syncJournalToOrderChargeTx(tx, companyId, createdEntries, updatedVoucher.id, actor);
  if (counterpart) {
    await syncIntercompanyCounterpartTx(tx, {
      voucherId,
      counterpart,
      oldTotal: lockedVoucher.totalAmount,
      newTotal: updatedVoucher.totalAmount,
      newVoucherDate: updatedVoucher.voucherDate,
      actor,
    });
  }

  return {
    voucher: updatedVoucher,
    entries: createdEntries,
    oldEntries,
    existingVoucher: lockedVoucher,
  };
}
