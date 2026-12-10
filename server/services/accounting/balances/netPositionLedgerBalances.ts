import { db, type DatabaseOrTransaction } from "../../../db";
import type { AccountBalance } from "../../../netPositionHelper";
import { loadBalanceRows } from "./ledgerBalanceEngine";

/**
 * Ledger-account balances for a net-position report, read from the one
 * balance engine (audit 3.8) instead of a report-local SUM over
 * voucher_entries.
 *
 * Each value is the account's posted movement on the historical USD base
 * (base_debit/base_credit, falling back to debit/credit) of the company's own
 * live vouchers booked on or before `asOf` by COALESCE(effective_date,
 * voucher_date) — the engine's rules 2 to 4, which the Excel export and the
 * dated snapshot already restated in their own SQL. The account's opening is
 * NOT included: the net-position classifier adds it from the account record.
 *
 * Ledger accounts a customer owns have no engine row (their lines are the
 * customer's), so they are absent here; every net-position profile leaves
 * them out of the account pass anyway (netPositionRules.ts).
 *
 * The map carries the net movement on the debit or the credit side; the
 * classifier only ever reads debit − credit.
 */
export async function loadNetPositionLedgerBalances(
  companyId: number,
  asOf: string | null,
  executor: DatabaseOrTransaction = db
): Promise<Map<number, AccountBalance>> {
  const rows = await loadBalanceRows(executor, { companyId, asOf, kind: "ledger" });
  const balances = new Map<number, AccountBalance>();
  for (const row of rows) {
    if (row.id === null || row.baseMovement.isZero()) continue;
    const net = row.baseMovement.toNumber();
    balances.set(row.id, net > 0 ? { debit: net, credit: 0 } : { debit: 0, credit: -net });
  }
  return balances;
}
