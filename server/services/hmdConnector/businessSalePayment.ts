import { and, eq, isNull } from "drizzle-orm";
import { bankAccounts, ledgerAccounts, voucherEntries, customers } from "@shared/schema";
import Decimal from "decimal.js";
import { SecurityFault } from "hmd-system-connector/security";
import type { connectorTransaction } from "./connectorTransaction";
type Tx = ReturnType<typeof connectorTransaction>;
type Entry = typeof voucherEntries.$inferSelect;
function refuse(): never {
  throw new SecurityFault("approval_conflict");
}
function target(entry: Entry) {
  const targets = [entry.bankAccountId, entry.customerId, entry.ledgerAccountId].filter((x) => x !== null);
  if (targets.length !== 1 || entry.employeeId || entry.fixedAssetId || entry.supplierId || entry.factorySupplierId)
    refuse();
  return { bank: entry.bankAccountId, customer: entry.customerId, ledger: entry.ledgerAccountId };
}
async function verifyAccount(tx: Tx, companyId: number, entry: Entry) {
  const payment = target(entry);
  const table = payment.bank ? bankAccounts : payment.customer ? customers : ledgerAccounts;
  const id = payment.bank ?? payment.customer ?? payment.ledger;
  if (!id) refuse();
  const [account] = await tx
    .select({ id: table.id })
    .from(table)
    .where(
      and(
        eq(table.id, id),
        eq(table.companyId, companyId),
        eq(table.active, true),
        isNull(table.deletedAt),
        table === ledgerAccounts ? eq(ledgerAccounts.isHidden, false) : undefined
      )
    )
    .for("share");
  if (!account) refuse();
  return payment;
}
export async function salePayment(tx: Tx, companyId: number, voucherId: number, total: string) {
  const rows = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)))
    .orderBy(voucherEntries.id)
    .for("update");
  const amount = new Decimal(total);
  const debit = rows.find((r) => amount.eq(r.debitAmount ?? 0) && new Decimal(r.creditAmount ?? 0).isZero());
  const credit = rows.find((r) => amount.eq(r.creditAmount ?? 0) && new Decimal(r.debitAmount ?? 0).isZero());
  if (rows.length !== 2 || !amount.gt(0) || !debit || !credit?.ledgerAccountId) refuse();
  const payment = await verifyAccount(tx, companyId, debit);
  const revenue = await verifyAccount(tx, companyId, credit);
  return { rows, payment, revenue };
}
