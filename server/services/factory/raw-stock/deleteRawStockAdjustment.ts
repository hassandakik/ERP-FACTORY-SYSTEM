import { db } from "../../../db";
import { withFactoryValuationEventTx } from "../factoryStockValueEvents";
import { toMoney } from "../../../lib/money";
import { factoryRawMaterialAdjustments } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { ZERO } from "../../../routes/factory/raw-stock/registerRawStockAdjustmentReadRoutes";
import { setFactoryRawStockReceivedKg } from "../factory-stock-writes/factoryRawStockWrites";

interface DeleteRawStockAdjustmentInput {
  companyId: number;
  id: number;
  adj: { kg: string };
  stockRows: { id: number; receivedKg: string }[];
}

export function deleteRawStockAdjustment({ companyId, id, adj, stockRows }: DeleteRawStockAdjustmentInput) {
  return db.transaction((tx) =>
    withFactoryValuationEventTx(
      tx,
      companyId,
      "WASTE",
      { sourceType: "factory-raw-deduct-restore", sourceId: id },
      async () => {
        let remaining = toMoney(adj.kg);
        for (const row of stockRows) {
          if (remaining.lte("0.001")) break;
          const received = toMoney(row.receivedKg);
          // Add back all remaining to this row (newest first)
          await setFactoryRawStockReceivedKg(
            tx,
            { companyId, rawStockId: row.id },
            received.plus(remaining).toFixed(3)
          );
          remaining = ZERO;
        }
        // Hard-delete the DEDUCT record
        await tx
          .delete(factoryRawMaterialAdjustments)
          .where(and(eq(factoryRawMaterialAdjustments.id, id), eq(factoryRawMaterialAdjustments.companyId, companyId)));
      }
    )
  );
}
