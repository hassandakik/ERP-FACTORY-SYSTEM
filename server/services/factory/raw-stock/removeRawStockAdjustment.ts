import { db } from "../../../db";
import { factoryRawMaterialAdjustments, factoryDaybookEntries, vouchers } from "@shared/schema";
import { and, eq, ilike } from "drizzle-orm";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirementHelpers";

interface RemoveRawStockAdjustmentInput {
  id: number;
  companyId: number;
  retirementActor: VoucherRetirementActor;
}

export function removeRawStockAdjustment({ id, companyId, retirementActor }: RemoveRawStockAdjustmentInput) {
  return db.transaction(async (tx) => {
    await tx
      .update(factoryRawMaterialAdjustments)
      .set({ deletedAt: new Date() })
      .where(and(eq(factoryRawMaterialAdjustments.id, id), eq(factoryRawMaterialAdjustments.companyId, companyId)));

    // Delete linked OFFLOAD_RAW_STOCK daybook entry (referenceId = adjustment id)
    await tx
      .delete(factoryDaybookEntries)
      .where(
        and(
          eq(factoryDaybookEntries.companyId, companyId),
          eq(factoryDaybookEntries.txType, "OFFLOAD_RAW_STOCK"),
          eq(factoryDaybookEntries.referenceId, id)
        )
      );

    // Delete linked voucher (pattern: FACTORY-MANUAL-{id}-*)
    const linkedVouchers = await tx
      .select({ id: vouchers.id })
      .from(vouchers)
      .where(
        and(
          eq(vouchers.companyId, companyId),
          eq(vouchers.sourceModule, "FACTORY"),
          ilike(vouchers.voucherNumber, `FACTORY-MANUAL-${id}-%`)
        )
      );
    if (linkedVouchers.length > 0) {
      const vIds = linkedVouchers.map((v) => v.id);
      // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
      await retireVouchersTx(tx, {
        companyId,
        voucherIds: vIds,
        reason: "factory-raw-stock-adjustment-delete",
        actor: retirementActor,
      });
    }
  });
}
