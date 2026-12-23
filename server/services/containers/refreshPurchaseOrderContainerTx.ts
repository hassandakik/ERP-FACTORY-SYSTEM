// Extracted from ../../routes/containers/containerFreightWriteRoutes.ts
import { containers, purchaseOrders } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { moneyString, sumMoney } from "../../lib/money";
import { syncContainerCharges } from "../../routes/containers/containerChargeSync";
import { syncPurchaseOrderOwnFreightVoucherTx } from "../../routes/containers/purchaseOrderOwnFreightVoucher";
import { updateLockedPurchaseOrder } from "../../routes/containers/updateLockedPurchaseOrder";
import { totalFreightCharges } from "../../routes/containers/totalFreightCharges";
import type { DbTransaction } from "../../db";
export async function refreshPurchaseOrderContainerTx(
  tx: DbTransaction,
  req: Parameters<typeof updateLockedPurchaseOrder>[0]["req"],
  edit: Parameters<typeof updateLockedPurchaseOrder>[0]["cfw1"]
) {
  const {
    existingPO,
    newFreight,
    chargesWereEdited,
    poChargeRows,
    newFreightOwnAccountId,
    newFreightPaidBy,
    oldFreightPaidBy,
    freightVoucherNeedsUpdate,
  } = edit;
  // (interco sync moved to unconditional block below the transaction)

  // Update container totals if applicable
  const [container] = await tx
    .select()
    .from(containers)
    .where(and(eq(containers.id, existingPO.containerId), eq(containers.companyId, existingPO.companyId)))
    .limit(1);
  if (container) {
    await updateContainerTotalsTx(tx, edit);
  }

  // Sync container_charges table when PO charges are edited
  if (chargesWereEdited && existingPO.containerId) {
    await syncContainerCharges(tx, existingPO.containerId, poChargeRows);
  }

  // ── Freight own-account voucher ───────────────────────────────────
  // Create/update/retire the standalone own-account freight Payment
  // voucher (see ./purchaseOrderOwnFreightVoucher.ts).
  await syncPurchaseOrderOwnFreightVoucherTx(tx, req, {
    existingPO: existingPO,
    container,
    newFreight: newFreight,
    newFreightOwnAccountId: newFreightOwnAccountId,
    newFreightPaidBy: newFreightPaidBy,
    oldFreightPaidBy: oldFreightPaidBy,
    freightVoucherNeedsUpdate: freightVoucherNeedsUpdate,
  });
}

export async function updateContainerTotalsTx(
  tx: DbTransaction,
  edit: Pick<
    Parameters<typeof updateLockedPurchaseOrder>[0]["cfw1"],
    | "existingPO"
    | "id"
    | "newFreight"
    | "newItemsTotal"
    | "newSurcharge"
    | "newFumigation"
    | "newDocumentCharges"
    | "newDiscount"
    | "newOtherCharges"
  >
) {
  const {
    existingPO,
    id,
    newFreight,
    newItemsTotal,

    newSurcharge,
    newFumigation,
    newDocumentCharges,
    newDiscount,
    newOtherCharges,
  } = edit;
  // Get all POs for this container and recalculate totals
  const containerPOs = await tx
    .select()
    .from(purchaseOrders)
    .where(
      and(eq(purchaseOrders.companyId, existingPO.companyId), eq(purchaseOrders.containerId, existingPO.containerId))
    );
  // Use the new values for this PO, the stored ones for the others.
  const poAmounts = containerPOs.map((po) =>
    po.id === id
      ? {
          itemsTotal: newItemsTotal,
          freight: newFreight,
          surcharge: newSurcharge,
          fumigation: newFumigation,
          documentCharges: newDocumentCharges,
          discount: newDiscount,
          otherCharges: newOtherCharges,
        }
      : po
  );
  const totalItemsCost = sumMoney(poAmounts.map((po) => po.itemsTotal));
  const totalCharges = totalFreightCharges(poAmounts);

  // Update container totals
  await tx
    .update(containers)
    .set({
      itemsTotal: moneyString(totalItemsCost),
      chargesTotal: moneyString(totalCharges),
      grandTotal: moneyString(totalItemsCost.plus(totalCharges)),
    })
    .where(eq(containers.id, existingPO.containerId));
}
