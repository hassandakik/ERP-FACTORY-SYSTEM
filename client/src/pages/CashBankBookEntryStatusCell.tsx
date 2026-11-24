// Extracted from ./CashBankReconciliation.tsx
import { type BookEntry } from "./CashBankReconciliationTypes";

export function CashBankBookEntryStatusCell({ item }: { item: BookEntry }) {
  return (
    <td className="p-2">
      {!item.currencyVerified
        ? "FX unverified"
        : item.matched
          ? "Matched"
          : item.eligible
            ? "Uncleared"
            : "Other currency"}
    </td>
  );
}
