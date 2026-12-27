import { db } from "../../../../db";
import { vouchers, factoryFxAllocations, factorySupplierFxTransfers, factoryDaybookEntries } from "@shared/schema";
import { and, eq, isNull, like } from "drizzle-orm";
import { retireVouchersTx } from "../../../accounting/voucher-retirement/voucherRetirement";
import { writeDaybookEntry } from "../../helpers/factoryRecordHelpers";
import { toMoney } from "../../../../lib/money";
import type { VoucherRetirementActor } from "../../../accounting/voucher-retirement/voucherRetirementHelpers";

interface DeleteSupplierFxTransferInput {
  companyId: number;
  id: number;
  transfer: { fromCurrencyCode: string; fromAmount: string; toAmountUsd: string; date: string };
  retirementActor: VoucherRetirementActor;
  clientDate: string;
}

export function deleteSupplierFxTransfer({
  companyId,
  id,
  transfer,
  retirementActor,
  clientDate,
}: DeleteSupplierFxTransferInput) {
  return db.transaction(async (tx) => {
    // Retire the exact financial posting before retiring its source.
    // A failed retirement rolls back the entire transfer deletion.
    const linked = await tx
      .select({ id: vouchers.id })
      .from(vouchers)
      .where(
        and(
          eq(vouchers.companyId, companyId),
          isNull(vouchers.deletedAt),
          like(vouchers.voucherNumber, `FACTORY-SFX-${id}-%`)
        )
      );
    if (linked.length > 0) {
      await retireVouchersTx(tx, {
        companyId,
        voucherIds: linked.map((v) => v.id),
        reason: "factory-supplier-fx-transfer-delete",
        actor: retirementActor,
      });
    }
    // Cascade-delete allocation rows before removing the transfer
    await tx
      .delete(factoryFxAllocations)
      .where(and(eq(factoryFxAllocations.fxTransferId, id), eq(factoryFxAllocations.companyId, companyId)));

    await tx
      .delete(factorySupplierFxTransfers)
      .where(and(eq(factorySupplierFxTransfers.id, id), eq(factorySupplierFxTransfers.companyId, companyId)));

    // Remove the original daybook entry that was written when this transfer was created.
    // Without this, the SUPPLIER_FX_TRANSFER row lingers in the daybook even after deletion.
    await tx
      .delete(factoryDaybookEntries)
      .where(
        and(
          eq(factoryDaybookEntries.companyId, companyId),
          eq(factoryDaybookEntries.txType, "SUPPLIER_FX_TRANSFER"),
          eq(factoryDaybookEntries.referenceId, id)
        )
      );

    await writeDaybookEntry(tx, {
      companyId,
      txDate: clientDate,
      txType: "SUPPLIER_FX_TRANSFER_DELETE",
      description: `FX Transfer deleted: ${transfer.fromCurrencyCode} ${toMoney(transfer.fromAmount).toFixed(2)} → USD ${toMoney(transfer.toAmountUsd).toFixed(2)} (dated ${transfer.date})`,
    });
  });
}
