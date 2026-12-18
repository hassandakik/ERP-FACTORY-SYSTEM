import type { PoolClient } from "pg";
import { one } from "./moduleSupport";
import { connectorTransaction } from "./connectorTransaction";
import { isPerpetualInventoryActive } from "../accounting/perpetualInventory/cutover";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { openPeriodRevision } from "./accountingMutationSupport";

export async function postingDay(db: PoolClient, c: number) {
  const tx = connectorTransaction(db);
  const day = await companyBusinessDate(c, tx);
  if (!(await isPerpetualInventoryActive(tx, c, day))) throw Error("Inventory cutover required");
  await openPeriodRevision(tx, c, day);
  return day;
}
export async function ledger(db: PoolClient, c: number, code: string) {
  return (
    await one<{ id: number }>(
      db,
      "select id from ledger_accounts where company_id=$1 and code=$2 and active and deleted_at is null and sub_type is distinct from 'Group' for share",
      [c, code]
    )
  ).id;
}
export function pair(voucherKey: string, debit: number, credit: number, amount: string) {
  return [
    { voucherKey, accountId: debit, side: "debit", amount },
    { voucherKey, accountId: credit, side: "credit", amount },
  ];
}
export async function journal(
  db: PoolClient,
  c: number,
  voucherId: number,
  day: string,
  entries: ReturnType<typeof pair>
) {
  await one(
    db,
    `select v.id from vouchers v join voucher_entries e on e.voucher_id=v.id and e.company_id=v.company_id where v.company_id=$1 and v.id=$2 and v.voucher_date=$3 and v.deleted_at is null and not coalesce(v.optional,false) and v.currency='USD' group by v.id having count(*)=$4`,
    [c, voucherId, day, entries.length]
  );
  if (new Set(entries.map((e) => e.accountId)).size !== entries.length) throw Error("Duplicate account");
  for (const row of entries)
    await one(
      db,
      `select id from voucher_entries where company_id=$1 and voucher_id=$2 and ledger_account_id=$3 and coalesce(debit_amount,0)=$4 and coalesce(credit_amount,0)=$5`,
      [c, voucherId, row.accountId, row.side === "debit" ? row.amount : "0", row.side === "credit" ? row.amount : "0"]
    );
}
