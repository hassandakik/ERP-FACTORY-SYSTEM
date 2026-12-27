import { toMoney } from "../../lib/money";

type JournalEntryAmounts = {
  customerId: number | null;
  ledgerAccountId: number | null;
  creditAmount: string | null;
};

/**
 * The customer a saved journal names and its ledger credit lines with a
 * positive amount, each with its ledger account. Null when no line names a customer.
 */
export function journalCustomerLedgerCredits<T extends JournalEntryAmounts>(savedEntries: T[]) {
  const customerId = savedEntries.find((entry) => entry.customerId !== null)?.customerId;
  if (customerId === null || customerId === undefined) return null;
  const credits = savedEntries.filter(
    (entry): entry is T & { ledgerAccountId: number } =>
      entry.ledgerAccountId !== null && entry.customerId === null && toMoney(entry.creditAmount).gt(0)
  );
  return { customerId, credits };
}
