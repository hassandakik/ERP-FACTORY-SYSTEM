import type { PurchaseOrder } from "@shared/schema";
import { toMoney } from "../../lib/money";

/**
 * A PO's freight and its parent freight creditor account. Freight counts as
 * parent-paid only when the parent pays a positive amount to a set account.
 */
export function poParentFreight(po: Pick<PurchaseOrder, "freightPaidBy" | "freight" | "freightParentAccountId">) {
  const poFreightPaidBy: string = po.freightPaidBy || "supplier";
  const poFreightAmt = toMoney(po.freight);
  const poFreightParentAcctId: number | null = po.freightParentAccountId ? Number(po.freightParentAccountId) : null;
  const poHasParentFreight = poFreightPaidBy === "parent" && poFreightAmt.greaterThan(0) && !!poFreightParentAcctId;
  return { poFreightAmt, poFreightParentAcctId, poHasParentFreight };
}
