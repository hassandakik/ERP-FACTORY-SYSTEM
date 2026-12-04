import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { rows } from "./planRetailInventoryOpeningTx";

export type LocationStockValue = {
  locationId: number;
  name: string;
  accountId: number | null;
  untracked: string;
  accounts: { accountId: number; booked: string }[];
  value: string;
};
async function locationAccountBalances(tx: DatabaseOrTransaction, companyId: number, list: number[]) {
  const balances = list.length
    ? await rows<{ id: number; name: string; balance: string }>(
        tx,
        sql`
   SELECT a.id,a.name,(CASE WHEN a.opening_balance_side='Cr' THEN -COALESCE(a.opening_balance,0)
     ELSE COALESCE(a.opening_balance,0) END + COALESCE(j.net,0))::text AS balance
   FROM ledger_accounts a LEFT JOIN (
     SELECT e.ledger_account_id,sum(e.debit_amount-e.credit_amount) AS net FROM voucher_entries e
     JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=${companyId}
     WHERE e.company_id=${companyId} AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,false)
       AND e.ledger_account_id IN (${sql.join(
         list.map((id) => sql`${id}`),
         sql`, `
       )}) GROUP BY e.ledger_account_id
   ) j ON j.ledger_account_id=a.id WHERE a.company_id=${companyId}
     AND a.id IN (${sql.join(
       list.map((id) => sql`${id}`),
       sql`, `
     )}) ORDER BY a.id
 `
      )
    : [];
  if (balances.length !== list.length) throw Error("A pinned stock account is missing from the active company");
  return balances;
}

/** A shared GL account has one ledger balance. Show its location contributions
 * separately; assigning that balance to each store would multiply the asset. */
export async function retailLocationAssetControl(
  tx: DatabaseOrTransaction,
  companyId: number,
  ids: number[],
  locations: LocationStockValue[]
) {
  const accounts = new Map<number, { expected: InstanceType<typeof MoneyDecimal>; locations: Set<number> }>();
  const bucket = (id: number) => {
    let b = accounts.get(id);
    if (!b) {
      b = { expected: new MoneyDecimal(0), locations: new Set() };
      accounts.set(id, b);
    }
    return b;
  };
  const add = (id: number, location: number, amount: string) => {
    const b = bucket(id);
    b.locations.add(location);
    b.expected = b.expected.plus(amount);
  };
  let unmapped = new MoneyDecimal(0);
  for (const l of locations) {
    if (l.accountId) add(l.accountId, l.locationId, l.untracked);
    else unmapped = unmapped.plus(l.untracked);
    for (const a of l.accounts) add(a.accountId, l.locationId, a.booked);
  }
  for (const id of ids) bucket(id);
  const list = [...accounts.keys()].sort((a, b) => a - b);
  const balances = await locationAccountBalances(tx, companyId, list);
  const gl = balances.map((a) => {
    const b = bucket(a.id),
      ledger = new MoneyDecimal(a.balance).toDecimalPlaces(2);
    const expected = b.expected.toDecimalPlaces(2);
    return {
      accountId: a.id,
      name: a.name,
      locations: [...b.locations].sort((x, y) => x - y),
      expected: expected.toFixed(2),
      ledger: ledger.toFixed(2),
      difference: ledger.minus(expected).toFixed(2),
    };
  });
  return {
    locations: locations.map((l) => ({
      locationId: l.locationId,
      name: l.name,
      value: new MoneyDecimal(l.value).toFixed(2),
      ordinary: new MoneyDecimal(l.untracked).toFixed(2),
      tracked: l.accounts.reduce((v, a) => v.plus(a.booked), new MoneyDecimal(0)).toFixed(2),
    })),
    accounts: gl,
    unmapped: unmapped.toFixed(2),
    reconciled: unmapped.isZero() && gl.every((a) => a.difference === "0.00"),
  };
}
