/**
 * VoucherTypeBadge — extracted sub-component.
 *
 * Extracted from TransactionJournal.tsx during the Phase 4 god-file split.
 */

import { voucherTypePillClass } from "@/lib/statusColors";

export function VoucherTypeBadge({ type, label }: { type: string; label?: string }) {
  const cls = voucherTypePillClass(type);
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-sm text-xs font-medium ${cls}`}>
      {label ?? type}
    </span>
  );
}

// ─── Company colour pill ───────────────────────────────────────────────────────
