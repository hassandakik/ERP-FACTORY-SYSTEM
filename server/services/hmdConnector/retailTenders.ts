import Decimal from "decimal.js";
import type { PoolClient } from "pg";
import { exact, one } from "./moduleSupport";
import { connectorTransaction } from "./connectorTransaction";
import { resolveRetailPaymentAccountTx } from "../retail/retailPaymentAccounts";

export type Tender = {
  accountKind: "ledger" | "bank";
  accountId: number;
  paymentKind: "cash" | "bank";
  amount: string;
};
export async function checkedPayments(db: PoolClient, c: number, cash: number, parts: Tender[], total: string) {
  if (!parts.length || parts.length > 8 || !Decimal.sum(...parts.map((p) => p.amount)).eq(total))
    throw Error("Payment mismatch");
  const payments = [];
  for (const p of parts) {
    const target = p.accountKind === "bank" ? { bankAccountId: p.accountId } : { ledgerAccountId: p.accountId };
    const account = await resolveRetailPaymentAccountTx(connectorTransaction(db), c, target);
    if (account.method !== p.paymentKind || new Decimal(p.amount).lte(0)) throw Error("Tender changed");
    if (p.accountKind === "ledger") {
      if (cash !== p.accountId) throw Error("Wrong shift account");
    } else
      await one(
        db,
        "select id from bank_accounts where company_id=$1 and id=$2 and active and deleted_at is null and coalesce(opening_balance_currency,'USD')='USD' for share",
        [c, p.accountId]
      );
    payments.push({ ...target, amount: p.amount, method: account.method });
  }
  return payments;
}
export async function allocation(
  db: PoolClient,
  c: number,
  r: { saleId: number; locationId: number; shiftId: number },
  { cash, history, total }: { cash: number; history: { total: string; refunded: string }; total: string }
) {
  const rows = (
    await db.query<{
      amount: string;
      ledger: number | null;
      bank: number | null;
      method: "cash" | "bank";
      prior: string;
    }>(
      `select p.amount,p.ledger_account_id ledger,p.bank_account_id bank,p.method,
 coalesce((select sum(x.amount) from retail_pos_payments x where x.company_id=p.company_id and x.sale_id=p.sale_id and x.payment_type='refund' and x.related_payment_id=p.id),0) prior
 from retail_pos_payments p where p.company_id=$1 and p.sale_id=$2 and p.location_id=$3 and p.shift_id=$4 and p.payment_type='payment' order by id limit 9 for update`,
      [c, r.saleId, r.locationId, r.shiftId]
    )
  ).rows;
  const originalTenders: Tender[] = [],
    tenders: Tender[] = [];
  let left = new Decimal(total),
    prior = new Decimal(history.refunded);
  for (const p of rows) {
    if (!["cash", "bank"].includes(p.method) || Boolean(p.ledger) === Boolean(p.bank))
      throw Error("Unsupported refund");
    const part: Tender = {
      accountKind: p.bank ? "bank" : "ledger",
      accountId: p.bank ?? p.ledger ?? 0,
      paymentKind: p.method,
      amount: exact(p.amount),
    };
    originalTenders.push(part);
    const used = Decimal.min(prior, p.amount);
    if (!used.eq(p.prior)) throw Error("Original tender allocation changed");
    prior = prior.minus(used);
    const amount = Decimal.min(left, new Decimal(p.amount).minus(used));
    if (amount.gt(0)) tenders.push({ ...part, amount: amount.toFixed(2) });
    left = left.minus(amount);
  }
  await checkedPayments(db, c, cash, originalTenders, history.total);
  if (!fullyAllocated(prior, left)) throw Error("Refund exceeds available payments");
  return { originalTenders, tenders };
}
function fullyAllocated(prior: Decimal, left: Decimal) {
  return prior.isZero() && left.isZero();
}
