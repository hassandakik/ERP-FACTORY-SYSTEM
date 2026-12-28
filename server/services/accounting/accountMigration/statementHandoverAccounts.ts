// Extracted from ./statementHandoverExecute.ts
import { eq, sql } from "drizzle-orm";
import { customers, ledgerAccounts } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { currencyTotals } from "./statementHandoverPlan";
import { previewStatementHandoverTx } from "./statementHandoverPreview";
import { lockCompany } from "../../../lib/companyLocks";

export const STATEMENT_HANDOVER_ACTION = "ACCOUNT_STATEMENT_HANDOVER";
export type StatementHandoverActor = { userId: string; username: string };

export async function lockPair(tx: DbTransaction, a: number, b: number) {
  for (const id of [a, b].sort((x, y) => x - y)) {
    await lockCompany(tx, "accountMigration", id);
  }
}

export async function liveLines(tx: DbTransaction, companyId: number, ledgerId: number, customerId: number | null) {
  const rows = await tx.execute<Parameters<typeof currencyTotals>[0][number]>(sql`
    SELECT e.debit_amount AS "debitAmount", e.credit_amount AS "creditAmount", e.transaction_currency AS "transactionCurrency",
           e.transaction_debit_amount AS "transactionDebitAmount", e.transaction_credit_amount AS "transactionCreditAmount",
           e.base_debit_amount AS "baseDebitAmount", e.base_credit_amount AS "baseCreditAmount"
      FROM public.voucher_entries e JOIN public.vouchers v ON v.id=e.voucher_id
     WHERE (e.ledger_account_id=${ledgerId} OR (e.ledger_account_id IS NULL AND e.customer_id=${customerId ?? -1}))
       AND v.company_id=${companyId} AND NOT v.optional AND v.deleted_at IS NULL`);
  return rows.rows;
}

export async function createHandoverSuccessor(
  tx: DbTransaction,
  dest: number,
  d: Awaited<ReturnType<typeof previewStatementHandoverTx>>["data"]
) {
  await assertTransactionCompanyScope(tx, dest);
  const [successor] = await tx
    .insert(ledgerAccounts)
    .values({
      companyId: dest,
      code: d.successor.code,
      name: d.successor.name,
      accountType: d.original.accountType,
      subType: d.original.subType,
      openingBalance: "0",
      openingBalanceSide: d.original.openingBalanceSide ?? null,
      active: true,
    })
    .returning();
  let successorCustomerId: number | null = null;
  if (d.customer) {
    const [original] = await tx.select().from(customers).where(eq(customers.id, d.customer.id));
    const [created] = await tx
      .insert(customers)
      .values({
        companyId: dest,
        code: d.customer.successorCode,
        legalName: original.legalName,
        phone: original.phone,
        ledgerAccountId: successor.id,
        openingBalance: "0",
        openingBalanceSide: original.openingBalanceSide,
        statementNote: original.statementNote,
        paymentTermsDays: original.paymentTermsDays,
        active: true,
      })
      .returning();
    successorCustomerId = created.id;
  }
  return { successor, successorCustomerId };
}
