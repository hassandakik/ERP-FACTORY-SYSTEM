import { and, eq, isNull, or, sql } from "drizzle-orm";
import { ledgerAccounts } from "@shared/schema";
import { db, type DatabaseOrTransaction } from "../../db";
import { historicalLedgerRole, assertHistoricalLedgerBinding } from "./verifiedHistoricalLedgerRoles";

/**
 * A legacy ledger may have a numeric/custom code. A name used by an internal
 * posting role can be recovered from its audited rename, scoped to the same
 * company and record ID. Never use this helper for user-entered name searches
 * or automatic linking of unrelated records.
 */
export function ledgerRoleNameMatch(name: string) {
  return or(
    eq(ledgerAccounts.name, name),
    sql`EXISTS (
      SELECT 1 FROM audit_log rename
      WHERE rename.company_id = ${ledgerAccounts.companyId}
        AND rename.table_name = 'ledger_accounts'
        AND rename.action = 'update'
        AND rename.record_id = ${ledgerAccounts.id}
        AND rename.changes->'name'->>'old' = ${name}
    )`
  );
}

/** Return a verified legacy binding before consulting mutable aliases. */
export async function findVerifiedLedgerAccountByRole(
  executor: DatabaseOrTransaction,
  companyId: number,
  roleName: string
): Promise<typeof ledgerAccounts.$inferSelect | undefined> {
  const binding = historicalLedgerRole(companyId, roleName);
  if (!binding) return undefined;
  // Exact company/ID/code fingerprint also keeps unrelated test or fresh-install
  // rows from being mistaken for a production historical account.
  const [account] = await executor
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.id, binding.id),
        eq(ledgerAccounts.code, binding.code)
      )
    );
  if (!account) return undefined;
  assertHistoricalLedgerBinding(binding, account);
  return account;
}

export async function findLedgerAccountByRoleName(
  executor: DatabaseOrTransaction,
  companyId: number,
  roleName: string
): Promise<typeof ledgerAccounts.$inferSelect | undefined> {
  const verified = await findVerifiedLedgerAccountByRole(executor, companyId, roleName);
  if (verified) return verified;
  const matches = await executor
    .select()
    .from(ledgerAccounts)
    .where(
      and(eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt), ledgerRoleNameMatch(roleName))
    )
    .limit(2);

  if (matches.length > 1) {
    throw new Error(
      `Multiple ledger accounts match accounting role "${roleName}" in this company; resolve the account binding before posting.`
    );
  }
  return matches[0];
}

/**
 * Preserve the original classification of accounts that legacy reporting
 * recognized by name. The displayed name remains current. The first audited
 * old name is evidence of the original name even across repeated renames.
 */
export async function readLedgerClassificationNames(executor: DatabaseOrTransaction, companyId: number) {
  const result = await executor.execute<{ id: number; role_name: string } & Record<string, unknown>>(sql`
    SELECT DISTINCT ON (a.record_id) a.record_id AS id, a.changes->'name'->>'old' AS role_name
    FROM audit_log a
    JOIN ledger_accounts l ON l.id = a.record_id AND l.company_id = a.company_id
    WHERE a.company_id = ${companyId}
      AND a.table_name = 'ledger_accounts' AND a.action = 'update'
      AND NULLIF(a.changes->'name'->>'old', '') IS NOT NULL
    ORDER BY a.record_id, a.created_at, a.id
  `);
  return new Map(result.rows.map((row) => [Number(row.id), row.role_name]));
}

export function companyLedgerClassificationNames(companyId: number) {
  return readLedgerClassificationNames(db, companyId);
}
