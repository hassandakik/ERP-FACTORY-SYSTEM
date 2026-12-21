import { and, eq, isNull, sql, or } from "drizzle-orm";
import { companies, ledgerAccounts } from "@shared/schema";
import { db, type DatabaseOrTransaction, type DbTransaction } from "../../db";

type Role = "receivable" | "payable";
type Ledger = typeof ledgerAccounts.$inferSelect;

export function legacyPoAccountCode(role: Role, counterpartyId: number): string {
  return `PO-IC-${role === "receivable" ? "AR" : "AP"}-${counterpartyId}`;
}

/**
 * Legacy PO intercompany accounts used a company display name in the account
 * name or code. The counterparty is the explicit parent/child relationship,
 * never a company looked up by its name. Use the stable pair code for newly
 * created accounts and the actual ledger ID in existing posted evidence.
 */
async function pairIdentity(executor: DatabaseOrTransaction, companyId: number, counterpartyId: number, role: Role) {
  if (companyId === counterpartyId) throw new Error("Invalid intercompany PO pair");
  const childId = role === "receivable" ? counterpartyId : companyId;
  const parentId = role === "receivable" ? companyId : counterpartyId;
  const [child] = await executor
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, childId), eq(companies.parentCompanyId, parentId)))
    .limit(1);
  if (!child) throw new Error("Legacy PO account requires the explicit parent company relationship");
  const [counterparty] = await executor
    .select({ name: companies.name })
    .from(companies)
    .where(eq(companies.id, counterpartyId))
    .limit(1);
  if (!counterparty) throw new Error("Intercompany counterparty is missing");
  const history = await executor.execute<{ old_name: string } & Record<string, unknown>>(sql`
    SELECT DISTINCT changes->'name'->>'old' AS old_name
      FROM audit_log
     WHERE company_id = ${counterpartyId}
       AND record_id = ${counterpartyId} AND table_name = 'companies' AND action = 'update'
       AND NULLIF(changes->'name'->>'old', '') IS NOT NULL
  `);
  const names = [...new Set([counterparty.name, ...history.rows.map((row) => row.old_name)])];
  // Old names can later be reused by another company. Do not infer ownership
  // from such a label; only the pair code or prior explicitly linked voucher
  // may identify an account in that case.
  const collisions = await executor.execute<{ name: string } & Record<string, unknown>>(sql`
    SELECT name FROM companies WHERE id <> ${counterpartyId}
    UNION
    SELECT changes->'name'->>'old' AS name FROM audit_log
      WHERE table_name = 'companies' AND action = 'update' AND company_id <> ${counterpartyId}
        AND NULLIF(changes->'name'->>'old', '') IS NOT NULL
  `);
  const reused = new Set(collisions.rows.map((row) => row.name.toLowerCase()));
  const uniqueNames = names.filter((name) => !reused.has(name.toLowerCase()));
  return {
    childId,
    parentId,
    names: uniqueNames,
    ambiguousNames: names.length !== uniqueNames.length,
    name: counterparty.name + " Credit",
  };
}

async function resolveExisting(
  executor: DatabaseOrTransaction,
  companyId: number,
  counterpartyId: number,
  role: Role,
  identity: Awaited<ReturnType<typeof pairIdentity>>
): Promise<Ledger | undefined> {
  const code = legacyPoAccountCode(role, counterpartyId);
  const requiredType = role === "receivable" ? "Asset" : "Liability";
  const [canonical] = await executor
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, code)))
    .limit(1);
  if (canonical) {
    if (canonical.deletedAt || !canonical.active || canonical.accountType !== requiredType)
      throw new Error(`Intercompany PO account ${code} is inactive or has an invalid type`);
    return canonical;
  }

  const labels = identity.names.map((name) => (name + " Credit").toLowerCase());
  const codes = identity.names.map((name) => name.toUpperCase().replace(/\s+/g, "_") + "_CREDIT");
  const nameList = labels.length
    ? sql.join(
        labels.map((name) => sql`${name}`),
        sql`, `
      )
    : sql`NULL`;
  const codeList = codes.length
    ? sql.join(
        codes.map((name) => sql`${name}`),
        sql`, `
      )
    : sql`NULL`;
  // Historical parent PO receipts: a canonical source identity or a voucher
  // number that explicitly encodes the child ID, plus a single positive debit.
  // No fuzzy account-name, amount-only or date-only matching.
  const postedIdentity =
    role === "receivable"
      ? sql`EXISTS (
    SELECT 1 FROM voucher_entries e
    JOIN vouchers v ON v.id = e.voucher_id AND v.company_id = e.company_id
    WHERE e.company_id = ${companyId} AND e.ledger_account_id = ${ledgerAccounts.id}
      AND v.deleted_at IS NULL AND v.optional = FALSE AND v.voucher_type = 'Journal'
      AND e.debit_amount > 0 AND e.credit_amount = 0
      AND NOT EXISTS (SELECT 1 FROM voucher_entries other
         WHERE other.voucher_id = v.id AND other.company_id = v.company_id AND other.id <> e.id AND other.debit_amount > 0)
      AND (v.voucher_number LIKE ${"IC-" + identity.childId + "-%"} OR EXISTS (
        SELECT 1 FROM accounting_posting_requests r
        WHERE r.company_id = v.company_id AND r.voucher_id = v.id
          AND r.source_type IN ('po-import','purchase-order')
          AND split_part(r.source_id, ':', 1) = ${String(identity.childId)}
      ))
  )`
      : sql`FALSE`;
  const matches = await executor
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.accountType, requiredType),
        isNull(ledgerAccounts.deletedAt),
        or(
          sql`lower(${ledgerAccounts.name}) IN (${nameList})`,
          sql`${ledgerAccounts.code} IN (${codeList})`,
          sql`EXISTS (SELECT 1 FROM audit_log a WHERE a.company_id = ${companyId}
         AND a.table_name = 'ledger_accounts' AND a.action = 'update'
         AND a.record_id = ${ledgerAccounts.id}
         AND lower(a.changes->'name'->>'old') IN (${nameList}))`,
          postedIdentity
        )
      )
    )
    .limit(2);
  if (matches.length > 1)
    throw new Error("Ambiguous legacy PO intercompany account; configure the correct ledger before posting");
  if (!matches[0] && identity.ambiguousNames)
    throw new Error("A counterparty name was reused; configure the intercompany ledger explicitly");
  if (matches[0] && !matches[0].active) throw new Error("Legacy PO intercompany account is inactive");
  return matches[0];
}

export async function findLegacyPoAccount(
  executor: DatabaseOrTransaction,
  companyId: number,
  counterpartyId: number,
  role: Role
) {
  const identity = await pairIdentity(executor, companyId, counterpartyId, role);
  return resolveExisting(executor, companyId, counterpartyId, role, identity);
}

export async function getOrCreateLegacyPoAccount(
  tx: DbTransaction,
  companyId: number,
  counterpartyId: number,
  role: Role
): Promise<Ledger> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${"legacy-po-account:" + companyId + ":" + counterpartyId + ":" + role}))`
  );
  const identity = await pairIdentity(tx, companyId, counterpartyId, role);
  const existing = await resolveExisting(tx, companyId, counterpartyId, role, identity);
  if (existing) return existing;
  const [created] = await tx
    .insert(ledgerAccounts)
    .values({
      companyId,
      code: legacyPoAccountCode(role, counterpartyId),
      name: identity.name,
      accountType: role === "receivable" ? "Asset" : "Liability",
      subType: role === "receivable" ? "Current Asset" : "Current Liability",
      openingBalance: "0",
      openingBalanceSide: role === "receivable" ? "Dr" : "Cr",
      active: true,
    })
    .returning();
  if (!created) throw new Error("Unable to create intercompany PO account");
  return created;
}

/** Finds or creates the legacy PO account in its own transaction (under the same advisory lock). */
export function ensureLegacyPoAccount(companyId: number, counterpartyId: number, role: Role): Promise<Ledger> {
  return db.transaction((tx) => getOrCreateLegacyPoAccount(tx, companyId, counterpartyId, role));
}
