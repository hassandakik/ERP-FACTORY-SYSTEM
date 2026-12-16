// Extracted from ./useLocationVouchersState.ts
import type { Transaction } from "./LocationVouchersTypes";
import { voucherEditPath } from "@/pages/daybook/voucherEditRoute";

export const getTransactionEditUrl = (txn: Transaction): string | null => {
  if (txn.isOpeningBalance) return null;
  const vchType = (txn.vchType || "").toLowerCase();
  if (vchType === "production" || vchType === "consumption")
    return txn.voucherId
      ? voucherEditPath({ id: txn.voucherId, voucherType: vchType === "production" ? "Production" : "Consumption" })
      : null;
  if (vchType === "pos") return txn.voucherId ? `/pos/edit/${txn.voucherId}` : null;
  if (vchType === "stock transfer")
    return txn.voucherId ? voucherEditPath({ id: txn.voucherId, voucherType: "Stock Transfer" }) : null;
  if (vchType === "credit note" || vchType === "debit note")
    return txn.voucherId ? `/vouchers?tab=creditnote&edit=${txn.voucherId}` : null;
  if (vchType === "po offload") return txn.poId ? `/purchase-orders/${txn.poId}` : null;
  return null;
};
