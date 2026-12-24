import { and, eq, inArray, isNull } from "drizzle-orm";
import { poLineItems, stockItems, type PurchaseOrder } from "@shared/schema";
import { SecurityFault } from "hmd-system-connector/security";
import { amountInput, cents } from "../../routes/containers/purchaseOrderItemsUpdateHelpers";
import { sumMoney } from "../../lib/money";
import type { connectorTransaction } from "./connectorTransaction";
type Tx = ReturnType<typeof connectorTransaction>;
type Row = typeof poLineItems.$inferSelect;
export type LineEdit = { lineId: number; quantity: string; rate: string };
function deny(): never {
  throw new SecurityFault("approval_conflict");
}
function values(quantity: string, rate: string) {
  if (!/^\d{1,12}(\.\d{1,3})?$/.test(quantity) || !/^\d{1,12}(\.\d{1,2})?$/.test(rate)) deny();
  const q = amountInput(quantity),
    r = amountInput(rate),
    value = q.times(r);
  if (!q.gt(0) || !r.gt(0) || value.lt("0.005") || value.gte("1e18")) deny();
  return { quantity: q.toFixed(3), rate: cents(r), lineTotal: cents(value) };
}
function validateOld(order: PurchaseOrder, rows: Row[]) {
  const amounts = rows.map((r) => {
    if (r.nativeRate !== null || r.nativeLineTotal !== null || values(r.quantity, r.rate).lineTotal !== r.lineTotal)
      deny();
    return amountInput(r.quantity).times(r.rate);
  });
  if (!order.itemsTotal || !sumMoney(amounts).toDecimalPlaces(2).eq(order.itemsTotal)) deny();
}
export async function prepareLines(tx: Tx, order: PurchaseOrder, rows: Row[], edits: LineEdit[]) {
  const byId = new Map(edits.map((e) => [e.lineId, e]));
  if (byId.size !== edits.length || rows.length !== edits.length || !rows.length) deny();
  validateOld(order, rows);
  const ids = [...new Set(rows.map((r) => r.stockItemId))];
  const items = await tx
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(
      and(
        inArray(stockItems.id, ids),
        eq(stockItems.companyId, order.companyId),
        eq(stockItems.active, true),
        isNull(stockItems.deletedAt)
      )
    )
    .orderBy(stockItems.id)
    .for("share");
  if (items.length !== ids.length) deny();
  const next = rows.map((r) => {
    const edit = byId.get(r.id);
    if (!edit) deny();
    return { id: r.id, stockItemId: r.stockItemId, ...values(edit.quantity, edit.rate) };
  });
  const total = sumMoney(next.map((r) => amountInput(r.quantity).times(r.rate)));
  if (total.gte("1e18")) deny();
  const changed = next.filter((r, i) => r.quantity !== rows[i].quantity || r.rate !== rows[i].rate);
  return { itemsTotal: cents(total), changed };
}
export async function writeLines(tx: Tx, poId: number, plan: Awaited<ReturnType<typeof prepareLines>>) {
  for (const { id, stockItemId, ...values } of plan.changed) {
    const [saved] = await tx
      .update(poLineItems)
      .set(values)
      .where(and(eq(poLineItems.id, id), eq(poLineItems.poId, poId), eq(poLineItems.stockItemId, stockItemId)))
      .returning();
    if (
      !saved ||
      saved.quantity !== values.quantity ||
      saved.rate !== values.rate ||
      saved.lineTotal !== values.lineTotal
    )
      deny();
  }
}
