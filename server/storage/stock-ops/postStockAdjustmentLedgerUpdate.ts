// Extracted from ./updateStockAdjustment.ts
import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import * as schema from "@shared/schema";
import { type StockAdjustmentItem } from "@shared/schema";
import { stockAdjustmentHeaderTotal, stockAdjustmentNetLine } from "./stockAdjustmentTotals";
import { syncStockAdjustmentInventoryTx } from "../../services/accounting/perpetualInventory/stockAdjustments";
import {
  inventoryLedgerNetTx,
  postReversalResidualTx,
  sumDecimals,
} from "../../services/inventory/value-exact-reversal/valueExactReversal";
import { type UpdatedStockAdjustment } from "./updateStockTransfer";
import type { replaceStockAdjustmentItems } from "./replaceStockAdjustmentItems";
import type { lockStockAdjustmentVoucher } from "./lockStockAdjustmentVoucher";
import { insertVoucherEntriesTx } from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";

export async function postStockAdjustmentLedgerUpdate(
  {
    isOptional,
    productionAccountId,
    location,
    reversalDeltas,
    ledgerBefore,
    updatedAdjustment,
    voucher,
  }: Pick<
    Awaited<ReturnType<typeof replaceStockAdjustmentItems>>,
    "isOptional" | "productionAccountId" | "location" | "reversalDeltas" | "ledgerBefore" | "updatedAdjustment"
  > &
    Pick<Awaited<ReturnType<typeof lockStockAdjustmentVoucher>>, "voucher">,
  totalProductionValue: Decimal,
  totalConsumptionValue: Decimal,
  adjustmentType: string,
  tx: DbTransaction,
  existingAdjustment: {
    id: number;
    voucherId: number;
    locationId: number;
    adjustmentType: string;
    notes: string | null;
    createdAt: Date;
  },
  adjustmentItems: StockAdjustmentItem[],
  locationId: number,
  voucherHeader: { voucherDate?: string; description?: string } | undefined,
  productionDelta: Decimal,
  consumptionDelta: Decimal,
  afterWriteTx: ((tx: DbTransaction, result: UpdatedStockAdjustment) => Promise<void>) | undefined
) {
  if (!isOptional) {
    // Production and consumption post to the same STOCK_ADJUSTMENT account: one net line (wave 12).
    const netLine = stockAdjustmentNetLine(totalProductionValue, totalConsumptionValue, adjustmentType);
    if (netLine && productionAccountId) {
      await insertVoucherEntriesTx(tx, {
        voucherId: existingAdjustment.voucherId,
        ledgerAccountId: productionAccountId,
        ...netLine,
      });
    }
  }

  const headerTotal = stockAdjustmentHeaderTotal(adjustmentType, adjustmentItems);
  const [updatedVoucher] = await tx
    .update(schema.vouchers)
    .set({
      totalAmount: headerTotal,
      locationId,
      ...(voucherHeader?.description !== undefined ? { description: voucherHeader.description } : {}),
      ...(voucherHeader?.voucherDate !== undefined ? { voucherDate: voucherHeader.voucherDate } : {}),
    })
    .where(eq(schema.vouchers.id, existingAdjustment.voucherId))
    .returning();

  if (!updatedVoucher) throw new Error(`Voucher ${existingAdjustment.voucherId} not found`);

  // Perpetual inventory (wave 8.3): the voucher carries the inventory side of the adjustment.
  await syncStockAdjustmentInventoryTx(tx, voucher.companyId, existingAdjustment.voucherId);

  // Wave 11: the ledger must move with the sub-ledger. The edit moved the
  // sub-ledger by the reversal of the old lines plus the new lines; the
  // re-synced Inventory line moved the ledger by its own change. Whatever the
  // two differ by (a reversal that clamped because the stock was sold since,
  // or a voucher dated before the cut-over that carries no Inventory line)
  // is posted as a reversal difference, dated today.
  if (!isOptional) {
    const ledgerAfter = await inventoryLedgerNetTx(tx, location.companyId, [existingAdjustment.voucherId]);
    const subLedgerDelta = sumDecimals(reversalDeltas).plus(productionDelta).minus(consumptionDelta);
    await postReversalResidualTx(tx, {
      companyId: voucher.companyId,
      sourceType: "stock-adjustment-edit",
      sourceId: `${existingAdjustment.voucherId}:${Date.now().toString(36)}`,
      reference: voucher.voucherNumber,
      subLedgerDelta,
      ledgerDelta: ledgerAfter.minus(ledgerBefore),
    });
  }

  const result = { adjustment: updatedAdjustment, items: adjustmentItems, voucher: updatedVoucher };
  if (afterWriteTx) await afterWriteTx(tx, result);
  return result;
}
