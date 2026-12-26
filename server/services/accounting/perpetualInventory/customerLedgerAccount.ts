import { sql } from "drizzle-orm";

import type { DbTransaction } from "../../../db";
import { ledgerAccountByCodeTx } from "./linkedJournal";

/**
 * The customer's ledger account, created and linked as the charge vouchers do
 * when missing. Account names are unique in a company, customer names are not:
 * a name another account already holds is followed by the customer's code.
 */
export async function customerLedgerAccountTx(
  tx: DbTransaction,
  companyId: number,
  customerId: number
): Promise<number> {
  const code = `CUST-${customerId}`;
  const found = await tx.execute<{ ledger_account_id: number | null; account_name: string | null }>(
    sql`SELECT c.ledger_account_id, c.legal_name || CASE WHEN EXISTS (
            SELECT 1 FROM ledger_accounts a WHERE a.company_id = c.company_id AND a.name = c.legal_name
               AND a.deleted_at IS NULL AND a.code IS DISTINCT FROM ${code}
          ) THEN ' (' || c.code || ')' ELSE '' END AS account_name
          FROM customers c WHERE c.id = ${customerId} AND c.company_id = ${companyId}`
  );
  const customer = found.rows[0];
  if (customer?.ledger_account_id) return customer.ledger_account_id;
  const accountId = await ledgerAccountByCodeTx(
    tx,
    companyId,
    code,
    customer?.account_name || `Customer ${customerId}`,
    "Asset"
  );
  await tx.execute(
    sql`UPDATE customers SET ledger_account_id = ${accountId} WHERE id = ${customerId} AND company_id = ${companyId}`
  );
  return accountId;
}
