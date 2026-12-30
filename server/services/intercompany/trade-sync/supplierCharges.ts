import { eq, inArray } from "drizzle-orm";
import { containerCharges, intercompanySharedChargeAllocations, purchaseOrders } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { cents, exactNonnegativeRate, fullPoCost } from "../payment-core/tradeRevisionMath";
import { isNettedIntercompanyTradeTx, rejectEdit, type TradeData } from "../tradeSyncLoadTradeTx";

const labels = {
  freight: "Freight",
  surcharge: "Surcharge",
  fumigation: "Fumigation",
  documentCharges: "Document Charges",
  discount: "Discount",
  otherCharges: "Other Charges",
};
type Field = keyof typeof labels;
export type SupplierCharges = Record<Field, string>;

export function planSupplierCharges(data: TradeData, charges?: SupplierCharges) {
  if (!charges) return null;
  assertSupplierScope(data);
  const source = data.source[0].po;
  const destination = data.destination.po;
  const changes = [];
  for (const field of Object.keys(labels) as Field[]) {
    const before = cents(source[field] ?? "0");
    if (!before.eq(cents(destination[field] ?? "0")))
      rejectEdit("Linked charges disagree. Review the original invoice.");
    const after = exactNonnegativeRate(charges[field]);
    if (before.eq(after)) continue;
    if (field === "freight") assertSupplierFreight(source, destination);
    const sign = field === "discount" ? -1 : 1;
    changes.push({ type: labels[field], previous: before.times(sign), amount: after.times(sign).toFixed(2) });
  }
  if (!changes.length) return null;
  const delta = fullPoCost({ ...charges, itemsTotal: null }).minus(fullPoCost({ ...source, itemsTotal: null }));
  return {
    charges,
    changes,
    delta,
    reference: "Supplier PO " + source.poNumber + " revision " + (data.trade.version + 1),
  };
}

type Plan = NonNullable<ReturnType<typeof planSupplierCharges>>;

async function writeContainerRows(tx: DbTransaction, data: TradeData, plan: Plan) {
  const containerId = data.physical.id;
  const rows = await tx
    .select()
    .from(containerCharges)
    .where(eq(containerCharges.containerId, containerId))
    .for("update");
  const shared = await tx
    .select({ id: intercompanySharedChargeAllocations.containerChargeId })
    .from(intercompanySharedChargeAllocations)
    .where(eq(intercompanySharedChargeAllocations.tradeId, data.trade.id));
  for (const change of plan.changes) {
    const matches = rows.filter((row) => row.chargeType === change.type);
    const row = matches[0];
    if (matches.length > 1 || row?.ledgerAccountId || (row && shared.some((entry) => entry.id === row.id)))
      rejectEdit("Correct shared or separately billed charges through the original invoice.");
    if (row && !cents(row.amount).eq(change.previous)) rejectEdit("Container charges do not match the supplier PO.");
    if (row) await tx.update(containerCharges).set({ amount: change.amount }).where(eq(containerCharges.id, row.id));
    else await tx.insert(containerCharges).values({ containerId, chargeType: change.type, amount: change.amount });
  }
}

/** Keep field corrections even when a discount exactly offsets another charge. */
export async function writeSupplierCharges(tx: DbTransaction, data: TradeData, plan: Plan | null) {
  if (!plan) return;
  if (!(await isNettedIntercompanyTradeTx(tx, data.trade.id)))
    rejectEdit("Legacy accruals require a reviewed charge correction.");
  await writeContainerRows(tx, data, plan);
  await tx
    .update(purchaseOrders)
    .set({ ...plan.charges, chargesEdited: true })
    .where(inArray(purchaseOrders.id, [data.source[0].po.id, data.destination.po.id]));
}

function assertSupplierFreight(source: TradeData["destination"]["po"], destination: TradeData["destination"]["po"]) {
  if (
    [source, destination].some(
      (po) => (po.freightPaidBy ?? "supplier") !== "supplier" || po.freightOwnAccountId || po.freightParentAccountId
    )
  )
    rejectEdit("Use the freight creditor workflow for separately paid freight.");
}

function assertSupplierScope(data: TradeData) {
  if (data.originKind !== "excel" || data.source.length !== 1 || data.physical.deletedAt)
    rejectEdit("A supplier charge correction requires one open imported supplier PO.");
}
