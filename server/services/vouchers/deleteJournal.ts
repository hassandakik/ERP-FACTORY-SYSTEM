import type { DbTransaction } from "../../db";
import { db } from "../../db";
import { sql, and, eq, or } from "drizzle-orm";
import {
  vouchers,
  voucherEntries,
  propertyPayments,
  interCompanyTransfers,
  intercompanyPaymentRequests,
} from "@shared/schema";
import { isRetailReversibleVoucher } from "../retail/retailVoucherDeletionPolicy";
import { deleteRetailSystemVoucherTx } from "../retail/retail-voucher-deletion/retailVoucherDeletion";
import { assertVoucherEditableTx } from "../accounting/voucherCorrection";
import { applyEmployeeBalanceDeltasTx } from "../accounting/employeeBalancePosting";
import { softDeleteInterCompanyCounterpartTx } from "../../routes/voucher-entries/delete";
import { writeVoucherAuditTx } from "../helpers/voucherAuditTrail";
import type { VoucherRetirementActor } from "../accounting/voucher-retirement/voucherRetirementHelpers";

interface DeleteJournalInput {
  voucherId: number;
  companyId: number;
  voucher: { voucherNumber: string };
  retirementActor: VoucherRetirementActor;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

async function releaseLinkedPayments(
  tx: DbTransaction,
  {
    voucherId,
    voucher,
    sessionUserId,
    sessionUsername,
  }: {
    voucherId: number;
    voucher: { voucherNumber: string };
    sessionUserId: string | undefined;
    sessionUsername: string | undefined;
  }
) {
  const linkedPayments = await tx.select().from(propertyPayments).where(eq(propertyPayments.voucherId, voucherId));
  for (const payment of linkedPayments) {
    if (payment.ledgerRowId) {
      await tx.execute(sql`
            UPDATE property_monthly_ledger
            SET paid_amount = GREATEST(0, paid_amount - ${payment.amount}::numeric)
            WHERE id = ${payment.ledgerRowId}
          `);
    }
    await tx.delete(propertyPayments).where(eq(propertyPayments.id, payment.id));
  }

  const linkedTransfers = await tx
    .select()
    .from(interCompanyTransfers)
    .where(or(eq(interCompanyTransfers.fromVoucherId, voucherId), eq(interCompanyTransfers.toVoucherId, voucherId)));
  for (const transfer of linkedTransfers) {
    // Wave 9: the other company's voucher is soft-deleted and audited, never hard-deleted.
    await tx.delete(interCompanyTransfers).where(eq(interCompanyTransfers.id, transfer.id));
    await softDeleteInterCompanyCounterpartTx(tx, {
      transfer,
      voucherId,
      voucherNumber: voucher.voucherNumber,
      actor: { userId: sessionUserId, username: sessionUsername },
    });
  }

  await tx
    .delete(intercompanyPaymentRequests)
    .where(
      and(eq(intercompanyPaymentRequests.fromVoucherId, voucherId), eq(intercompanyPaymentRequests.status, "pending"))
    );
}

export function deleteJournal({
  voucherId,
  companyId,
  voucher,
  retirementActor,
  sessionUserId,
  sessionUsername,
}: DeleteJournalInput) {
  return db.transaction(async (tx) => {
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
    if (!lockedVoucher) throw new Error("Voucher not found");
    if (lockedVoucher.deletedAt) {
      return { replayed: true, voucher: lockedVoucher, entries: [] };
    }
    if (isRetailReversibleVoucher(lockedVoucher)) {
      await deleteRetailSystemVoucherTx(tx, companyId, voucherId, retirementActor);
      return { replayed: false, voucher: lockedVoucher, entries: [] };
    }
    // Phase 22 A: not in a closed period (reverse instead); not an original with a live reversal.
    await assertVoucherEditableTx(tx, voucherId, { companyId, purpose: "delete" });

    const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
    await applyEmployeeBalanceDeltasTx({
      tx,
      companyId,
      entries,
      direction: "reverse",
      missingEmployeeBehavior: "skip",
    });
    await releaseLinkedPayments(tx, { voucherId, voucher, sessionUserId, sessionUsername });
    await tx
      .update(vouchers)
      .set({ deletedAt: new Date() })
      .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)));

    // Wave 12 (decision 2): audited with every line in this transaction.
    await writeVoucherAuditTx(tx, {
      actor: { userId: sessionUserId, username: sessionUsername, companyId },
      action: "delete",
      voucherId,
      before: { voucher: lockedVoucher, entries },
      after: null,
      extra: { softDelete: { new: true } },
    });

    return { replayed: false, voucher: lockedVoucher, entries };
  });
}
