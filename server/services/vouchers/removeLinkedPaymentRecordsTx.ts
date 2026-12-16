// Extracted from ../../routes/vouchers/centralPaymentReceiptDeleteRoute.ts
import type { DbTransaction } from "../../db";
import type { Request } from "express";
import { and, eq, or, sql } from "drizzle-orm";
import { interCompanyTransfers, intercompanyPaymentRequests, propertyPayments, vouchers } from "@shared/schema";
import { removeFactoryDaybookMirrorTx } from "../accounting/factoryDaybookMirrorRemoval";
import { softDeleteInterCompanyCounterpartTx } from "../../routes/voucher-entries/delete";

export async function removeLinkedPaymentRecordsTx(
  tx: DbTransaction,
  voucher: typeof vouchers.$inferSelect,
  userId: Request["session"]["userId"],
  req: Request
) {
  const voucherId = voucher.id;
  // Preserve the existing rental/property cleanup for any Payment/Receipt
  // voucher linked to a property payment row.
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

  // Inter-company counterpart: the transfer row is removed and the other
  // company's voucher is soft-deleted and audited (wave 9), never hard-deleted.
  const linkedTransfers = await tx
    .select()
    .from(interCompanyTransfers)
    .where(or(eq(interCompanyTransfers.fromVoucherId, voucherId), eq(interCompanyTransfers.toVoucherId, voucherId)));
  for (const transfer of linkedTransfers) {
    const otherVoucherId = transfer.fromVoucherId === voucherId ? transfer.toVoucherId : transfer.fromVoucherId;
    await tx.delete(interCompanyTransfers).where(eq(interCompanyTransfers.id, transfer.id));
    await softDeleteInterCompanyCounterpartTx(tx, {
      transfer,
      voucherId,
      voucherNumber: voucher.voucherNumber,
      actor: { userId, username: req.session.username },
    });
    if (otherVoucherId && otherVoucherId !== voucherId) {
      // The counterpart is out of the books, so its Daybook mirror goes too.
      await removeFactoryDaybookMirrorTx({ tx, voucherId: otherVoucherId });
    }
  }

  await loadTxDelete(tx, voucherId);
}
async function loadTxDelete(tx: DbTransaction, voucherId: number) {
  await tx
    .delete(intercompanyPaymentRequests)
    .where(
      and(eq(intercompanyPaymentRequests.fromVoucherId, voucherId), eq(intercompanyPaymentRequests.status, "pending"))
    );
}
