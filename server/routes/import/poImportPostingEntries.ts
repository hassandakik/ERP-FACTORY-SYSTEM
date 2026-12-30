import type { NewVoucherEntry } from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";
import { toMoney } from "../../lib/money";

/** The import builds two-decimal USD amounts. A zero-value leg has no ledger
 * effect and PostgreSQL refuses it. Keep every nonzero leg, including invalid
 * negative amounts so the existing database validation still rejects them. */
export function nonzeroPoImportEntries<T extends Pick<NewVoucherEntry, "debitAmount" | "creditAmount">>(
  entries: T[]
): T[] {
  return entries.filter((entry) => !toMoney(entry.debitAmount).isZero() || !toMoney(entry.creditAmount).isZero());
}
