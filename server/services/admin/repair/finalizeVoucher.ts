import type { DbTransaction } from "../../../db";
import { db } from "../../../db";
import { stockTransferVouchers, stockTransferItems, vouchers } from "@shared/schema";
import { eq } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import { adjustInventory } from "../../../inventoryHelper";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { canonicalStockMovementAdapter } from "./stockMovementRepairInput";
import { writeAuditEvent } from "../../audit";

interface FinalizeVoucherInput {
  voucher: { voucherType: string; voucherNumber: string };
  voucherId: number;
  companyId: number;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
  userId: string;
}

async function applyTransferStock(
  tx: DbTransaction,
  {
    voucher,
    voucherId,
    companyId,
    sessionUserId,
    sessionUsername,
  }: {
    voucher: { voucherType: string; voucherNumber: string };
    voucherId: number;
    companyId: number;
    sessionUserId: string | undefined;
    sessionUsername: string | undefined;
  }
) {
  if (voucher.voucherType === "Stock Transfer" || voucher.voucherType === "StockTransfer") {
    const [transferRecord] = await tx
      .select()
      .from(stockTransferVouchers)
      .where(eq(stockTransferVouchers.voucherId, voucherId));

    if (transferRecord) {
      const items = await tx
        .select()
        .from(stockTransferItems)
        .where(eq(stockTransferItems.transferId, transferRecord.id));

      const occurredAt = new Date().toISOString();
      for (const item of items) {
        const srcId = item.sourceLocationId || transferRecord.sourceLocationId;
        const qty = toMoney(item.quantity).toNumber();
        const rate = toMoney(item.rate).toNumber();
        if (srcId && qty > 0) {
          await adjustInventory(tx, srcId, item.stockItemId, -qty, companyId);
          await adjustInventory(tx, transferRecord.destinationLocationId, item.stockItemId, qty, companyId, rate);
          await postStockMovementTx(
            tx,
            {
              companyId,
              stockItemId: item.stockItemId,
              kind: "transfer",
              quantity: String(qty),
              unitCost: String(Math.max(rate || 0, 0)),
              fromLocationId: srcId,
              toLocationId: transferRecord.destinationLocationId,
              occurredAt,
              source: {
                sourceType: "voucher_finalize_stock_transfer",
                sourceId: String(voucherId),
                idempotencyKey: `voucher-finalize-transfer:${companyId}:${voucherId}:${item.id}`,
              },
              actor: {
                userId: sessionUserId,
                username: sessionUsername,
                reason: `Finalize ${voucher.voucherNumber}`,
              },
              allowNegativeStock: true,
            },
            canonicalStockMovementAdapter
          );
        }
      }

      await tx
        .update(stockTransferVouchers)
        .set({ inventoryApplied: true })
        .where(eq(stockTransferVouchers.id, transferRecord.id));
    }
  }
}

export function finalizeVoucher({
  voucher,
  voucherId,
  companyId,
  sessionUserId,
  sessionUsername,
  userId,
}: FinalizeVoucherInput) {
  return db.transaction(async (tx) => {
    await applyTransferStock(tx, { voucher, voucherId, companyId, sessionUserId, sessionUsername });

    const [updated] = await tx.update(vouchers).set({ optional: false }).where(eq(vouchers.id, voucherId)).returning();
    await writeAuditEvent(
      {
        userId,
        username: sessionUsername || "unknown",
        companyId,
        action: "update",
        tableName: "vouchers",
        recordId: voucherId,
        recordIdentifier: voucher.voucherNumber,
        changes: { optional: { old: true, new: false } },
      },
      tx
    );
    return updated;
  });
}
