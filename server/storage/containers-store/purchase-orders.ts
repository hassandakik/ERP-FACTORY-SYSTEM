import { assertPreparedZmwPurchaseCost } from "../../services/accounting/zambia/zambiaPurchaseCosting";
import {
  retireVouchersTx,
  type VoucherRetirementActor,
} from "../../services/accounting/voucher-retirement/voucherRetirement";
import { assertNoHeldOffloadSalesTx } from "../../services/containers/offload-suspended-sales/assertNoHeldOffloadSalesTx";
import { eq, and, sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import * as schema from "@shared/schema";
import type { PurchaseOrder, InsertPurchaseOrder, InsertPOLineItem } from "@shared/schema";
import { MoneyDecimal, toMoney } from "../../lib/money";
import {
  removePurchaseOrderGitTx,
  syncPurchaseOrderGitTx,
} from "../../services/accounting/perpetualInventory/stockReceipts";
import { insertPurchaseOrderWithLines, poChargesOf } from "./insertPurchaseOrderWithLines";
import { resolvePurchaseVoucherDescription } from "./resolvePurchaseVoucherDescription";
import { resolvePurchaseOrderPostingAccounts } from "./resolvePurchaseOrderPostingAccounts";
import { postPurchaseOrderVouchers } from "./postPurchaseOrderVouchers";

export async function createPurchaseOrder(
  po: InsertPurchaseOrder,
  voucherDateOverride?: string,
  /** Only native-ZMW callers provide all valued lines for an atomic write. */
  nativeLines?: Array<Omit<InsertPOLineItem, "poId">>
): Promise<PurchaseOrder> {
  // purchase_orders amounts and all linked landed-cost journals are historical
  // USD; a ZMW label alone would silently post native Kwacha as USD.
  await assertPreparedZmwPurchaseCost(po, voucherDateOverride);
  // The PO, its voucher(s), their lines and the PO's voucher link commit
  // together; they used to be separate autocommit writes.
  return db.transaction(async (tx) => {
    const insertedOrder = await insertPurchaseOrderWithLines(tx, po, nativeLines);
    if (insertedOrder.done) return insertedOrder.value;
    const { created, poFreight, poTotal } = insertedOrder;

    if (poTotal.gt(0) && po.companyId) {
      const voucherDescription = await resolvePurchaseVoucherDescription(po, tx);
      const { containerNum, descBase } = voucherDescription;

      const postingAccounts = await resolvePurchaseOrderPostingAccounts(tx, po);
      const { currentCompany, parentCompany, purchasesAccount } = postingAccounts;

      await postPurchaseOrderVouchers(
        { currentCompany, parentCompany, purchasesAccount, poFreight, poTotal, created, descBase, containerNum },
        voucherDateOverride,
        po,
        tx
      );
    }

    if (created.companyId) await syncPurchaseOrderGitTx(tx, created.companyId, created.id);
    return created;
  });
}

export async function updatePurchaseOrder(id: number, updates: Partial<InsertPurchaseOrder>): Promise<PurchaseOrder> {
  const [updated] = await db
    .update(schema.purchaseOrders)
    .set(updates)
    .where(eq(schema.purchaseOrders.id, id))
    .returning();
  return updated;
}

/**
 * Deletes a PO (and its container when it was the last PO) in one transaction.
 * Wave 16 (A): the PO voucher and the container's charge vouchers are retired
 * (soft delete with their lines, audited in this transaction, number and
 * posting identity released), not hard-deleted.
 */
export async function deletePurchaseOrder(
  id: number,
  actor?: VoucherRetirementActor | null,
  // Phase 21 (B): the caller's delete audit, written on this transaction.
  auditTx?: (tx: DbTransaction, po: schema.PurchaseOrder) => Promise<void>
): Promise<void> {
  await db.transaction((tx) => deletePurchaseOrderTx(tx, id, actor, auditTx));
}
export async function deletePurchaseOrderTx(
  tx: DbTransaction,
  id: number,
  actor?: VoucherRetirementActor | null,
  auditTx?: (tx: DbTransaction, row: schema.PurchaseOrder) => Promise<void>
): Promise<void> {
  const [po] = await tx.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id)).limit(1);
  if (!po) throw new Error("Purchase order not found");
  // Linked POs must be removed as a verified pair, never by the generic
  // single-company delete path.
  const [linkedDestination] = await tx
    .select({ id: schema.intercompanyTrades.id })
    .from(schema.intercompanyTrades)
    .where(eq(schema.intercompanyTrades.destinationPoId, id))
    .limit(1);
  const [linkedSource] = await tx
    .select({ id: schema.intercompanyTradeSourcePos.id })
    .from(schema.intercompanyTradeSourcePos)
    .where(eq(schema.intercompanyTradeSourcePos.sourcePoId, id))
    .limit(1);
  if (linkedDestination || linkedSource) {
    throw new Error(
      "This PO is linked to another company. Delete the full linked trade from Intercompany Receiving & Cancellation."
    );
  }

  const containerId = po.containerId;
  const poItemsTotal = toMoney(po.itemsTotal);
  const poCharges = poChargesOf(po);

  const [container] = await tx.select().from(schema.containers).where(eq(schema.containers.id, containerId)).limit(1);

  // Perpetual inventory (wave 8.2): a deleted PO takes its goods-in-transit journal with it.
  if (po.companyId) await removePurchaseOrderGitTx(tx, po.companyId, id);
  await tx.delete(schema.poLineItems).where(eq(schema.poLineItems.poId, id));
  await tx.delete(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));

  if (po.voucherId) {
    await retireVouchersTx(tx, {
      companyId: po.companyId,
      voucherIds: [po.voucherId],
      reason: "purchase-order-delete",
      actor,
    });
  }

  const remainingPOs = await tx
    .select()
    .from(schema.purchaseOrders)
    .where(eq(schema.purchaseOrders.containerId, containerId))
    .limit(1);

  if (remainingPOs.length === 0 && container) {
    await assertNoHeldOffloadSalesTx(tx, containerId);
    const chargeVouchers = await tx
      .select({ id: schema.vouchers.id })
      .from(schema.vouchers)
      .where(
        and(
          eq(schema.vouchers.companyId, po.companyId),
          sql`${schema.vouchers.description} LIKE ${"% - Container " + container.containerNumber}`
        )
      );
    await retireVouchersTx(tx, {
      companyId: po.companyId,
      voucherIds: chargeVouchers.map((voucher) => voucher.id),
      reason: "container-charge-voucher-removed-with-po",
      actor,
    });
    await tx.delete(schema.containerCharges).where(eq(schema.containerCharges.containerId, containerId));
    await tx.delete(schema.importLogs).where(eq(schema.importLogs.containerId, containerId));
    await tx.delete(schema.containers).where(eq(schema.containers.id, containerId));
  } else if (container) {
    const newItemsTotal = MoneyDecimal.max(0, toMoney(container.itemsTotal).minus(poItemsTotal));
    const newChargesTotal = MoneyDecimal.max(0, toMoney(container.chargesTotal).minus(poCharges));
    const newGrandTotal = newItemsTotal.plus(newChargesTotal);
    await tx
      .update(schema.containers)
      .set({
        itemsTotal: newItemsTotal.toFixed(2),
        chargesTotal: newChargesTotal.toFixed(2),
        grandTotal: newGrandTotal.toFixed(2),
      })
      .where(eq(schema.containers.id, containerId));
  }
  if (auditTx) await auditTx(tx, po);
}
