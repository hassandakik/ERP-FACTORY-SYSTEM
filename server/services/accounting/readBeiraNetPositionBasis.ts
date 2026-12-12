import { sql } from "drizzle-orm";
import { db } from "../../db";
import { roundCents } from "../../lib/money";

/** Source amounts for the Beira comparison at the requested cutoff, independent of its residual. */
export async function readBeiraNetPositionBasis(
  companyId: number,
  accounts: readonly { id: number; code: string }[],
  balances: ReadonlyMap<number, { debit: number; credit: number }>
) {
  const result = await db.execute<{ opening: string }>(sql`
    SELECT (
      COALESCE((
        SELECT SUM(CASE WHEN opening_balance_side = 'Cr' THEN -opening_balance ELSE opening_balance END)
        FROM ledger_accounts
        WHERE company_id = ${companyId} AND deleted_at IS NULL AND code IN ('CAS', 'HADCRD')
      ), 0) + COALESCE((
        SELECT SUM(CASE WHEN opening_balance_side = 'Dr' THEN opening_balance ELSE -opening_balance END)
        FROM suppliers WHERE company_id = ${companyId} AND deleted_at IS NULL
      ), 0)
    )::text AS opening
  `);
  return { opening: roundCents(result.rows[0].opening), ...beiraLedgerAmounts(accounts, balances) };
}

/** Purchase and duty cost, and the supplier cutover reclassification, from the cutoff balances. */
export function beiraLedgerAmounts(
  accounts: readonly { id: number; code: string }[],
  balances: ReadonlyMap<number, { debit: number; credit: number }>
) {
  const purchaseAndDutyCost = accounts.reduce((sum, account) => {
    if (account.code !== "PURCHASES" && account.code !== "DUTIES") return sum;
    const balance = balances.get(account.id);
    return balance ? sum + balance.debit - balance.credit : sum;
  }, 0);
  const clearing = accounts.find((account) => account.code === "SUP-CUTOVER-13");
  const balance = clearing && balances.get(clearing.id);
  return {
    purchaseAndDutyCost: roundCents(purchaseAndDutyCost),
    supplierReclassification: balance ? roundCents(balance.credit - balance.debit) : 0,
  };
}
