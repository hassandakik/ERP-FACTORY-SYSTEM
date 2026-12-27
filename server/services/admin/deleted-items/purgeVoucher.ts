import { db } from "../../../db";
import {
  vouchers,
  voucherEntries,
  purchaseOrders,
  containerSales,
  interCompanyTransfers,
  salaryAdvances,
  customerOrderCharges,
  wasteDispatches,
  propertyPayments,
  factoryTransporterTransactions,
  stockTransferVouchers,
  stockTransferItems,
} from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import { isRetiredVoucherNumber } from "../../accounting/voucher-retirement/voucherRetirement";
import { PermanentDeleteRefused, RETIRED_VOUCHER_NOT_DELETABLE_MESSAGE } from "./permanent-delete-helpers";
import { deleteLinesOfVoucherTx } from "../../accounting/voucher-entry-writes/voucherEntryWrites";
import { writeAuditEvent } from "../../audit";

interface PurgeVoucherInput {
  itemId: number;
  companyId: number;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

export function purgeVoucher({ itemId, companyId, sessionUserId, sessionUsername }: PurgeVoucherInput) {
  return db.transaction(async (tx) => {
    const [voucher] = await tx
      .select()
      .from(vouchers)
      .where(and(eq(vouchers.id, itemId), eq(vouchers.companyId, companyId)))
      .for("update");
    // Wave 18 (B): a voucher the system retired (renamed ~DEL) stays.
    if (isRetiredVoucherNumber(voucher?.voucherNumber)) {
      throw new PermanentDeleteRefused(RETIRED_VOUCHER_NOT_DELETABLE_MESSAGE);
    }
    const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, itemId));

    // ── Step 1: Null out nullable FKs in tables with onDelete: "restrict" ──
    await tx.update(purchaseOrders).set({ voucherId: null }).where(eq(purchaseOrders.voucherId, itemId));
    await tx.update(containerSales).set({ voucherId: null }).where(eq(containerSales.voucherId, itemId));
    await tx
      .update(interCompanyTransfers)
      .set({ fromVoucherId: null })
      .where(eq(interCompanyTransfers.fromVoucherId, itemId));
    await tx
      .update(interCompanyTransfers)
      .set({ toVoucherId: null })
      .where(eq(interCompanyTransfers.toVoucherId, itemId));
    await tx.update(salaryAdvances).set({ voucherId: null }).where(eq(salaryAdvances.voucherId, itemId));
    await tx.update(customerOrderCharges).set({ voucherId: null }).where(eq(customerOrderCharges.voucherId, itemId));
    await tx.update(wasteDispatches).set({ voucherId: null }).where(eq(wasteDispatches.voucherId, itemId));
    await tx.update(propertyPayments).set({ voucherId: null }).where(eq(propertyPayments.voucherId, itemId));
    await tx
      .update(factoryTransporterTransactions)
      .set({ voucherId: null })
      .where(eq(factoryTransporterTransactions.voucherId, itemId));

    // ── Step 2: Delete rows with notNull FKs ──────────────────────────
    // stock_transfer_vouchers.voucherId is notNull — delete its items first
    const stvRows = await tx
      .select({ id: stockTransferVouchers.id })
      .from(stockTransferVouchers)
      .where(eq(stockTransferVouchers.voucherId, itemId));
    if (stvRows.length > 0) {
      const stvIds = stvRows.map((r) => r.id);
      // transferId is the correct FK column on stock_transfer_items
      await tx.delete(stockTransferItems).where(inArray(stockTransferItems.transferId, stvIds));
      await tx.delete(stockTransferVouchers).where(inArray(stockTransferVouchers.id, stvIds));
    }

    // ── Step 3: Delete voucher entries (also cascade, but be explicit) ─
    await deleteLinesOfVoucherTx(tx, itemId);

    // ── Step 4: Delete the voucher itself ────────────────────────────
    await tx.delete(vouchers).where(and(eq(vouchers.id, itemId), eq(vouchers.companyId, companyId)));

    // ── Step 5: Audit, with the header and lines as they were ────────
    await writeAuditEvent(
      {
        userId: sessionUserId ?? "unknown",
        username: sessionUsername || "unknown",
        companyId: companyId,
        action: "delete",
        tableName: "vouchers",
        recordId: itemId,
        recordIdentifier: voucher?.voucherNumber ?? null,
        changes: {
          permanentDelete: { new: true },
          voucher: { old: voucher ?? null },
          entries: { old: entries },
          unlinkedStockTransferVoucherIds: { old: stvRows.map((r) => r.id) },
        },
      },
      tx
    );
  });
}
