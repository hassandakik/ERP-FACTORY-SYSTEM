import type { Voucher } from "./types";
import { Badge } from "@/components/ui/badge";
import { getVoucherTypeBadge } from "@/lib/voucherTypeBadge";

// Only this historical sale shares a journal with the migrated statement.
// Leave the ledger type, amounts and action handlers on the original voucher.
export function isAngolaTrade(v: Voucher) {
  return v.id === 21472 && v.voucherNumber === "JV-13-2026-000167" &&
    v.voucherType === "Journal" && !v.optional && !!v.description?.includes("CAAU5989692");
}

export const tradeDescription = "CAAU5989692 · HMD → ANGOLA NEW 2025 · INV-011995";

export function TradeBadges() {
  return <span className="inline-flex flex-wrap gap-1" title="Linked purchase and sale · Single posting JV-13-2026-000167">
    <Badge {...getVoucherTypeBadge("Purchase")}>Purchase</Badge>
    <Badge {...getVoucherTypeBadge("Sales")}>Sale</Badge>
  </span>;
}
