// Extracted from ./VoucherDetailsDialog.tsx to keep that module under the source-size cap.
import type { ViewVoucherEntry } from "./types";

const GC_OWNER_WITHDRAWAL_CLEARING_NAME = "gc owner withdrawal clearing";
const GC_SALES_CASH_NAME = "gc sales cash";

function normalizedAccountName(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

export function projectGcOwnerWithdrawalForDisplay(entries: ViewVoucherEntry[], entryBalances: Record<number, string>) {
  const isOwnerWithdrawal = entries.some(
    (entry) => normalizedAccountName(entry?.accountName) === GC_OWNER_WITHDRAWAL_CLEARING_NAME
  );
  if (!isOwnerWithdrawal) return { entries, entryBalances };

  const projectedEntries = entries.flatMap((entry) => {
    const accountName = normalizedAccountName(entry?.accountName);
    if (accountName === GC_OWNER_WITHDRAWAL_CLEARING_NAME) return [];

    if (
      accountName === GC_SALES_CASH_NAME &&
      parseFloat(entry?.debitAmount || "0") > 0 &&
      parseFloat(entry?.creditAmount || "0") === 0
    ) {
      return [
        {
          ...entry,
          debitAmount: "0",
          creditAmount: entry.debitAmount,
        },
      ];
    }

    return [entry];
  });

  const projectedBalances = { ...entryBalances };
  for (const entry of projectedEntries) {
    if (normalizedAccountName(entry?.accountName) !== GC_SALES_CASH_NAME) continue;
    const raw = Number(projectedBalances[entry.id]);
    if (Number.isFinite(raw)) projectedBalances[entry.id] = String(Math.abs(raw));
  }

  return { entries: projectedEntries, entryBalances: projectedBalances };
}
