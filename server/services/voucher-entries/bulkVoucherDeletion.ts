import { and, eq, sql } from "drizzle-orm";
import { vouchers } from "@shared/schema";
import { db } from "../../db";
import { reversePaidPayrollRunForVoucherTx } from "../../routes/voucher-entries/bulkDeletePayrollReversal";
import type { DeleteVoucherInput } from "../../routes/voucher-entries/deleteSoftDeleteInterCompanyCounterpartTx";
import { readVoucherAuditState, writeVoucherAuditTx } from "../../routes/helpers/voucherAuditTrail";
import { assertFxSourceVoucherDeletableTx } from "../accounting/automaticFxVoucherGuard";
import { syncFactoryInvoiceForChargeVoucherTx } from "../accounting/perpetualInventory/factoryInvoice";
import { syncPurchaseOrderGitForVoucherTx } from "../accounting/perpetualInventory/stockReceipts";
import { assertStandalonePurchaseVoucherDeletionTx } from "../accounting/purchaseVoucherDeletionGuard";
import type { sessionRetirementActor } from "../accounting/voucher-retirement/voucherRetirement";
import { reverseVoucherStockTx } from "../inventory/voucher-stock-reversal/voucherStockReversal";
import { deleteRetailSystemVoucherTx } from "../retail/retail-voucher-deletion/retailVoucherDeletion";
import { isRetailReversibleVoucher } from "../retail/retailVoucherDeletionPolicy";
import {
  reverseEmployeeBalancesTx,
  reverseIntercompanyLinksTx,
  reverseLinkedPropertyPaymentsTx,
} from "./deleteVoucherTx";

type BulkVoucherDeletion = Pick<DeleteVoucherInput, "companyId" | "voucher" | "occurredAt" | "actor"> & {
  retirementActor: ReturnType<typeof sessionRetirementActor>;
};

/**
 * One voucher of POST /api/vouchers/bulk-delete, in its own transaction, so a
 * refused voucher leaves the others deleted.
 */
export async function deleteVoucherOfBulk(input: BulkVoucherDeletion): Promise<void> {
  const { companyId, voucher, occurredAt, actor } = input;
  const id = voucher.id;
  await db.transaction(async (tx) => {
    await assertFxSourceVoucherDeletableTx(tx, companyId, id);
    await assertStandalonePurchaseVoucherDeletionTx(tx, companyId, voucher);
    if (isRetailReversibleVoucher(voucher)) {
      await deleteRetailSystemVoucherTx(tx, companyId, id, input.retirementActor);
      return;
    }
    const auditBefore = await readVoucherAuditState(tx, id);
    // Wave 11: every stock document moves back exactly the value its
    // lines moved, and a sale's COGS journal leaves with it.
    await reverseVoucherStockTx(tx, {
      companyId,
      voucher,
      occurredAt,
      actor: { ...actor, reason: `Bulk delete voucher ${voucher.voucherNumber}` },
      sourcePrefix: "bulk_voucher_delete",
      keyPrefix: "bulk-voucher-delete",
    });

    if (!voucher.optional) await reverseEmployeeBalancesTx(tx, companyId, id);
    await reverseLinkedPropertyPaymentsTx(tx, id);
    await reverseIntercompanyLinksTx(tx, { voucher, actor });

    // Soft delete: Set deletedAt instead of hard delete
    await tx
      .update(vouchers)
      .set({ deletedAt: new Date() })
      .where(and(eq(vouchers.id, id), eq(vouchers.companyId, companyId)));
    // Perpetual inventory (wave 8.2): a deleted PO voucher is no longer in transit.
    await syncPurchaseOrderGitForVoucherTx(tx, companyId, id);
    // Perpetual inventory (wave 8.4): an order whose charge this voucher carries re-syncs its invoice journal.
    await syncFactoryInvoiceForChargeVoucherTx(tx, companyId, id);

    // Cascade: remove factory daybook entries linked to this voucher
    await tx.execute(
      sql`DELETE FROM factory_daybook_entries WHERE reference_table = 'vouchers' AND reference_id = ${id}
        AND EXISTS (SELECT 1 FROM vouchers v WHERE v.id = ${id} AND v.company_id = ${companyId})`
    );

    // If this is a SAL- payroll voucher, also reverse the payroll run
    await reversePaidPayrollRunForVoucherTx(tx, companyId, voucher.voucherNumber);

    // Wave 12 (decision 2): audited with every line in this transaction;
    // a failed audit write rolls this voucher's delete back.
    await writeVoucherAuditTx(tx, {
      actor: { ...actor, companyId },
      action: "delete",
      voucherId: id,
      before: auditBefore,
      after: null,
      extra: { softDelete: { new: true }, bulkDelete: { new: true } },
    });
  });
}
