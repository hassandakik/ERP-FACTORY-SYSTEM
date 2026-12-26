import { intercompanySharedChargeAllocations, intercompanySharedChargePoAllocations } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";

type Money = InstanceType<typeof MoneyDecimal>;

/** Records one container's share of a shared invoice, and how that share splits over its purchase orders. */
export async function insertSharedAllocationTx(
  tx: DbTransaction,
  share: { invoiceId: number; tradeId: number; chargeId: number; amount: Money; pos: { poId: number; amount: Money }[] }
) {
  const { invoiceId, tradeId } = share;
  await tx.insert(intercompanySharedChargeAllocations).values({
    invoiceId,
    tradeId,
    amount: share.amount.toFixed(2),
    containerChargeId: share.chargeId,
  });
  await tx
    .insert(intercompanySharedChargePoAllocations)
    .values(share.pos.map((p) => ({ invoiceId, tradeId, sourcePoId: p.poId, amount: p.amount.toFixed(2) })));
}
