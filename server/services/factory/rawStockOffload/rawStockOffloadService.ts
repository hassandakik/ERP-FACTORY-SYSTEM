import { db, type DbTransaction } from "../../../db";
import { logAudit } from "../../../routes/helpers/auditHelpers";
import { writeOffloadDaybookTx } from "./offloadDaybookTx";
import { insertOffloadAdditionalChargesTx, writeFirstReceiptStockTx, writeSubsequentReceiptTx } from "./offloadStockTx";
import type { OffloadActor, OffloadOutcome, OffloadPlan, OffloadStockResult } from "./offloadTypes";
import {
  postOffloadAdditionalChargeVouchersTx,
  postOffloadDutyVoucherTx,
  postOffloadFreightVoucherTx,
  postOffloadOtherChargesVoucherTx,
  retirePreOffloadVouchersTx,
} from "./offloadVouchersTx";

/** Phase 21 (B): the offload audit, written on the offload's own transaction. */
async function writeOffloadAuditTx(tx: DbTransaction, plan: OffloadPlan, actor: OffloadActor) {
  const { companyId, containerId, receivedKg } = plan.request;
  await logAudit(
    {
      userId: actor.userId,
      username: actor.username,
      companyId,
      action: "offload",
      tableName: "production_raw_stock",
      recordId: containerId,
      recordIdentifier: `Container #${containerId} — ${receivedKg} kg`,
      changes: null,
    },
    tx
  );
}

/**
 * The financial half of a first receipt: daybook entries, retirement of the
 * pre-offload freight/OC vouchers, then the freight, other-charges, duty and
 * additional-charge vouchers. The FACTORY-FREIGHT- / FACTORY-OC- voucher
 * numbers carry the raw-stock row id as their posting identity.
 */
export async function postFirstReceiptAccountingTx(
  tx: DbTransaction,
  plan: OffloadPlan,
  stock: OffloadStockResult,
  actor: OffloadActor
): Promise<void> {
  const insertedCharges = await insertOffloadAdditionalChargesTx(tx, plan);
  await writeOffloadDaybookTx(tx, plan, stock, insertedCharges);
  await retirePreOffloadVouchersTx(tx, plan, actor.retirement);
  const postingId = stock.rawStock.id;
  await postOffloadFreightVoucherTx(tx, plan, postingId);
  await postOffloadOtherChargesVoucherTx(tx, plan, postingId);
  await postOffloadDutyVoucherTx(tx, plan, postingId);
  await postOffloadAdditionalChargeVouchersTx(tx, plan, insertedCharges);
}

/**
 * Write a planned offload in one atomic transaction. A continuation receipt
 * moves stock only (its financial posting happened on the first receipt); a
 * first receipt writes stock, then accounting. Both write the offload audit.
 */
export async function offloadContainer(plan: OffloadPlan, actor: OffloadActor): Promise<OffloadOutcome> {
  const createdBy = actor.userId || null;
  return db.transaction(async (tx) => {
    if (plan.receipt.isSubsequentReceipt) {
      const stock = await writeSubsequentReceiptTx(tx, plan, createdBy);
      await writeOffloadAuditTx(tx, plan, actor);
      return stock;
    }
    const stock = await writeFirstReceiptStockTx(tx, plan, createdBy);
    await postFirstReceiptAccountingTx(tx, plan, stock, actor);
    await writeOffloadAuditTx(tx, plan, actor);
    return stock;
  });
}
