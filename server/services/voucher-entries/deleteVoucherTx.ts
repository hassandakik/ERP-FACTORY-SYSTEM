import { VoucherCorrectionError } from "../accounting/voucherCorrection";
import { dateOnly } from "../accounting/voucherCorrectionHelpers";
import { hasClosedPosCorrectionHistoryTx } from "../accounting/closedPosCorrectionProtection";
import { assertStandalonePurchaseVoucherDeletionTx } from "../accounting/purchaseVoucherDeletionGuard";
import { cancelFxAgentSettlementVoucherTx } from "../factory/fxAgentSettlementCancellation";
import { isRetailReversibleVoucher } from "../retail/retailVoucherDeletionPolicy";
import { deleteRetailSystemVoucherTx } from "../retail/retail-voucher-deletion/retailVoucherDeletion";
import { type DbTransaction } from "../../db";
import { syncEmployeeBalancesFromEntries } from "../../routes/helpers/_helpers";
import { readVoucherAuditState, writeVoucherAuditTx } from "../../routes/helpers/voucherAuditTrail";
import {
  vouchers,
  voucherEntries,
  interCompanyTransfers,
  propertyPayments,
  intercompanyPaymentRequests,
} from "@shared/schema";
import { eq, and, or, sql } from "drizzle-orm";
import { reverseVoucherStockTx } from "../inventory/voucher-stock-reversal/voucherStockReversal";
import { syncPurchaseOrderGitForVoucherTx } from "../accounting/perpetualInventory/stockReceipts";
import { syncFactoryInvoiceForChargeVoucherTx } from "../accounting/perpetualInventory/factoryInvoice";
import {
  softDeleteInterCompanyCounterpartTx,
  type DeleteVoucherInput,
} from "../../routes/voucher-entries/deleteSoftDeleteInterCompanyCounterpartTx";
type DeletedVoucher = DeleteVoucherInput["voucher"];

/**
 * Under the shared management lock, a voucher carrying closed-POS correction
 * history is refused, and both of its accounting dates must be open.
 */
async function assertVoucherDeletableInOpenPeriodTx(tx: DbTransaction, companyId: number, voucher: DeletedVoucher) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(74122,${companyId})`);
  if (await hasClosedPosCorrectionHistoryTx(tx, companyId, voucher.id))
    throw new VoucherCorrectionError(
      409,
      "CLOSED_POS_CORRECTION_IMMUTABLE",
      "Use the linked current-period sale correction workflow."
    );
  await tx.execute(
    sql`SELECT erp_assert_accounting_date_open(${companyId},${dateOnly(voucher.voucherDate)}::date), erp_assert_accounting_date_open(${companyId},${dateOnly(voucher.effectiveDate) ?? dateOnly(voucher.voucherDate)}::date)`
  );
}

/** Gives each linked property payment back to the monthly ledger and removes the payment row. */
export async function reverseLinkedPropertyPaymentsTx(tx: DbTransaction, id: number) {
  const linkedPayments = await tx.select().from(propertyPayments).where(eq(propertyPayments.voucherId, id));
  for (const pmt of linkedPayments) {
    if (pmt.ledgerRowId) {
      await tx.execute(sql`
          UPDATE property_monthly_ledger
          SET paid_amount = GREATEST(0, paid_amount - ${pmt.amount}::numeric)
          WHERE id = ${pmt.ledgerRowId}
        `);
    }
    await tx.delete(propertyPayments).where(eq(propertyPayments.id, pmt.id));
  }
}

export async function reverseEmployeeBalancesTx(tx: DbTransaction, companyId: number, id: number) {
  const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, id));

  // Reverse the entries' effect on employee balances, in this transaction (wave 12).
  await syncEmployeeBalancesFromEntries(
    entries.map((e) => ({
      ledgerAccountId: e.ledgerAccountId,
      employeeId: e.employeeId,
      debitAmount: e.debitAmount,
      creditAmount: e.creditAmount,
    })),
    companyId,
    true, // reverse
    tx
  );
}
export async function reverseIntercompanyLinksTx(
  tx: DbTransaction,
  input: Pick<DeleteVoucherInput, "voucher" | "actor">
) {
  const { voucher } = input;
  const id = voucher.id;
  // IMPORTANT: If this voucher is one side of an inter-company transfer,
  // also take the OTHER side out of the books and remove the transfer record.
  // Wave 9: the other side is soft-deleted (lines kept) and audited under its
  // own company, in this transaction — it used to be hard-deleted unaudited.
  const linkedTransfersSingle = await tx
    .select()
    .from(interCompanyTransfers)
    .where(or(eq(interCompanyTransfers.fromVoucherId, id), eq(interCompanyTransfers.toVoucherId, id)));
  for (const transfer of linkedTransfersSingle) {
    await tx.delete(interCompanyTransfers).where(eq(interCompanyTransfers.id, transfer.id));
    await softDeleteInterCompanyCounterpartTx(tx, {
      transfer,
      voucherId: id,
      voucherNumber: voucher.voucherNumber,
      actor: { userId: input.actor.userId, username: input.actor.username },
    });
  }

  // Clean up any pending IC notification requests for this voucher
  // so recipients stop seeing the bell notification for a deleted payment.
  await tx
    .delete(intercompanyPaymentRequests)
    .where(and(eq(intercompanyPaymentRequests.fromVoucherId, id), eq(intercompanyPaymentRequests.status, "pending")));
}
/**
 * The delete of one voucher on the caller's transaction: stock and COGS
 * reversal, employee balances, linked property payments and inter-company
 * counterparts, soft delete and the audit. Shared by DELETE /api/vouchers/:id
 * and the Phase 9 cloud replay of a POS sale cancelled on the factory server.
 */
export async function deleteVoucherTx(tx: DbTransaction, input: DeleteVoucherInput): Promise<void> {
  const { companyId, voucher, occurredAt } = input;
  const id = voucher.id;
  await assertVoucherDeletableInOpenPeriodTx(tx, companyId, voucher);
  await assertStandalonePurchaseVoucherDeletionTx(tx, companyId, voucher);
  if (isRetailReversibleVoucher(voucher)) {
    await deleteRetailSystemVoucherTx(
      tx,
      companyId,
      id,
      input.retirementActor ?? {
        userId: input.actor.userId ?? "unknown",
        username: input.actor.username ?? "unknown",
      }
    );
    return;
  }
  if (
    await cancelFxAgentSettlementVoucherTx({
      tx,
      companyId,
      voucherId: id,
      actor: input.retirementActor,
      asOfDate: input.asOfDate,
    })
  )
    return;
  const auditBefore = await readVoucherAuditState(tx, id);
  // Wave 11: every stock document moves back exactly the value its lines
  // moved, and a sale's COGS journal leaves with it (voucherStockReversal).
  await reverseVoucherStockTx(tx, {
    companyId,
    voucher,
    occurredAt,
    actor: {
      userId: input.actor.userId,
      username: input.actor.username,
      reason: `Delete voucher ${voucher.voucherNumber}`,
    },
    sourcePrefix: "voucher_delete",
    keyPrefix: "voucher-delete",
  });

  if (!voucher.optional) await reverseEmployeeBalancesTx(tx, companyId, id);

  // IMPORTANT: If this voucher is linked to a property payment entry,
  // reverse the monthly ledger and delete the payment log row so the
  // rent balance and payment history stay consistent.
  await reverseLinkedPropertyPaymentsTx(tx, id);

  await reverseIntercompanyLinksTx(tx, input);

  // Soft delete: Keep voucher entries but set deletedAt on voucher
  // This automatically excludes entries from balance calculations
  // (calculateAccountBalance filters by isNull(vouchers.deletedAt))
  await tx.update(vouchers).set({ deletedAt: new Date() }).where(eq(vouchers.id, id));
  // Perpetual inventory (wave 8.2): a deleted PO voucher is no longer in transit.
  await syncPurchaseOrderGitForVoucherTx(tx, companyId, id);
  // Perpetual inventory (wave 8.4): an order whose charge this voucher carries re-syncs its invoice journal.
  await syncFactoryInvoiceForChargeVoucherTx(tx, companyId, id);

  // Wave 12 (decision 2): the deletion is audited with every line, in this
  // transaction; a failed audit write refuses the delete. (It used to be
  // written after commit, with lines read through `.catch(() => [])`.)
  await writeVoucherAuditTx(tx, {
    actor: { userId: input.actor.userId, username: input.actor.username, companyId },
    action: "delete",
    voucherId: id,
    before: auditBefore,
    after: null,
    extra: { softDelete: { new: true } },
  });
}
