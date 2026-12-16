import { voucherEntries } from "@shared/schema";
import { calcPoAmountsExact } from "../containerHelpers";
import { toMoney } from "../../../lib/money";

import type { purchaseOrders } from "@shared/schema";
export function planVoucherFreight(po: typeof purchaseOrders.$inferSelect) {
  const { grossTotal: poTotal, intercoTotal: poIntercoTotal } = calcPoAmountsExact({
    itemsTotal: po.itemsTotal,
    freight: po.freight,
    surcharge: po.surcharge,
    fumigation: po.fumigation,
    documentCharges: po.documentCharges,
    discount: po.discount,
    otherCharges: po.otherCharges,
    freightPaidBy: po.freightPaidBy,
  });
  const poFreightPaidBy: string = po.freightPaidBy || "supplier";
  const poFreight = toMoney(po.freight);
  const poFreightParentAccountId: number | null = freightAccount(po.freightParentAccountId);
  const poFreightOwnAccountId: number | null = freightAccount(po.freightOwnAccountId);
  const hasParentFreight = poFreightPaidBy === "parent" && poFreight.gt(0) && !!poFreightParentAccountId;
  const hasOwnFreight = poFreightPaidBy === "own" && poFreight.gt(0) && !!poFreightOwnAccountId;
  const hasEmbeddedFreight = hasParentFreight || hasOwnFreight;
  // Which account to credit for freight inside the purchase voucher
  const freightAccountId = hasParentFreight ? poFreightParentAccountId : hasOwnFreight ? poFreightOwnAccountId : null;

  // Local voucher amount: grossTotal when freight is embedded, intercoTotal otherwise.
  const poLocalTotal = hasEmbeddedFreight ? poTotal : poIntercoTotal;
  return {
    poTotal,
    poIntercoTotal,
    poFreight,
    poFreightParentAccountId,
    hasParentFreight,
    hasOwnFreight,
    freightAccountId,
    poLocalTotal,
  };
}
export function planParentEntries(
  entries: Pick<typeof voucherEntries.$inferSelect, "id" | "ledgerAccountId" | "debitAmount" | "creditAmount">[],
  parentCreditAcctId: number | null,
  poFreightParentAccountId: number
) {
  let parentCreditEntryId: number | null = null;
  let purchasesAcctId: number | null = null;
  const toDeleteIds: number[] = [];

  for (const entry of entries) {
    const acctId = entry.ledgerAccountId as number | null;
    const isDebit = toMoney(entry.debitAmount).gt(0) && toMoney(entry.creditAmount).isZero();
    const isCredit = toMoney(entry.creditAmount).gt(0) && toMoney(entry.debitAmount).isZero();

    if (isCredit && acctId === parentCreditAcctId && parentCreditEntryId === null) {
      // Keep this one — we'll update it to grossTotal
      parentCreditEntryId = entry.id;
    } else {
      // Everything else (wrong freight DRs/CRs, extra goods DRs, etc.) — delete
      toDeleteIds.push(entry.id);
      // Capture purchases account from any non-freight DR
      if (isDebit && acctId !== poFreightParentAccountId && !purchasesAcctId) {
        purchasesAcctId = acctId;
      }
    }
  }
  return { parentCreditEntryId, purchasesAcctId, toDeleteIds };
}

function freightAccount(id: unknown) {
  return id ? Number(id) : null;
}
