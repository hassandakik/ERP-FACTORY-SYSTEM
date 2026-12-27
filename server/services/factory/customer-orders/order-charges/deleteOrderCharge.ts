import { db } from "../../../../db";
import { lockOrderForChargeEditTx, OrderChargeHttpError } from "./orderChargeEditLock";
import { customerOrderCharges } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { recalculateFinalizedOrderChargesTx, syncOrderTotalsTx } from "../shared/orderChargeLedger";
import { recalculateOrderTotals } from "../../helpers/factoryRecordHelpers";
import { findUnlinkedChargeVouchersTx } from "./unlinkedChargeVouchers";
import { retireVouchersTx } from "../../../accounting/voucher-retirement/voucherRetirement";
import type { VoucherRetirementActor } from "../../../accounting/voucher-retirement/voucherRetirementHelpers";

interface DeleteOrderChargeInput {
  companyId: number;
  orderId: number;
  chargeId: number;
  retirementActor: VoucherRetirementActor;
}

export function deleteOrderCharge({ companyId, orderId, chargeId, retirementActor }: DeleteOrderChargeInput) {
  return db.transaction(async (tx) => {
    const order = await lockOrderForChargeEditTx(tx, companyId, orderId);

    // Phase 6: read FK linkage BEFORE deleting the charge so we can drop the linked voucher precisely
    const [chargeRow] = await tx
      .select({ voucherId: customerOrderCharges.voucherId })
      .from(customerOrderCharges)
      .where(and(eq(customerOrderCharges.orderId, orderId), eq(customerOrderCharges.id, chargeId)));
    if (!chargeRow) throw new OrderChargeHttpError(404, "Charge not found");
    const linkedVoucherId = chargeRow.voucherId ?? null;

    await tx
      .delete(customerOrderCharges)
      .where(and(eq(customerOrderCharges.orderId, orderId), eq(customerOrderCharges.id, chargeId)));

    if (order.status === "FINALIZED") await recalculateFinalizedOrderChargesTx(tx, order);
    else await recalculateOrderTotals(tx, orderId);

    // Phase 6: prefer FK-based delete; fall back to voucherNumber pattern for legacy unbacked rows
    let chargeVoucherIdsToDelete: number[] = [];
    if (linkedVoucherId) {
      chargeVoucherIdsToDelete.push(linkedVoucherId);
    } else {
      chargeVoucherIdsToDelete = await findUnlinkedChargeVouchersTx(tx, {
        invoiceNumber: order.invoiceNumber,
        orderId,
        chargeId,
        companyId,
      });
    }

    if (chargeVoucherIdsToDelete.length > 0) {
      // Wave 16 (A): retired with their lines (they used to be stripped), audited.
      await retireVouchersTx(tx, {
        companyId,
        voucherIds: chargeVoucherIdsToDelete,
        reason: "customer-order-charge-delete",
        actor: retirementActor,
      });
    }

    await syncOrderTotalsTx(tx, companyId, orderId);
  });
}
