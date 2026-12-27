import { db } from "../../../db";
import { factoryRawStock, factoryDaybookEntries } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import { syncContainerCommissionJournalTx } from "../containerCommissionJournal";

interface DeleteRawStockReceiptInput {
  rawStockId: number;
  companyId: number;
  row: { commissionAmount: string | null; containerId: number };
}

export function deleteRawStockReceipt({ rawStockId, companyId, row }: DeleteRawStockReceiptInput) {
  return db.transaction(async (tx) => {
    // Soft-delete the raw stock record
    await tx
      .update(factoryRawStock)
      .set({ deletedAt: new Date() })
      .where(and(eq(factoryRawStock.id, rawStockId), eq(factoryRawStock.companyId, companyId)));
    // Wave 14: a commission held on this row leaves the ledger with it.
    if (toMoney(row.commissionAmount ?? 0).greaterThan(0)) {
      await syncContainerCommissionJournalTx(tx, companyId, row.containerId);
    }

    // Delete linked OFFLOAD_RAW_STOCK daybook entry
    await tx
      .delete(factoryDaybookEntries)
      .where(
        and(
          eq(factoryDaybookEntries.companyId, companyId),
          eq(factoryDaybookEntries.txType, "OFFLOAD_RAW_STOCK"),
          eq(factoryDaybookEntries.referenceId, rawStockId)
        )
      );
  });
}
