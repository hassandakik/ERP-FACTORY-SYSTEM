/**
 * System account registry (2026-10 accounting audit, wave 5).
 *
 * Creating a company created no accounts. The accounts posting code relies on
 * were created later, on first use, by about 25 find-or-create helpers that
 * disagreed on names and types (a payable created as "EXPENSE", inventory reused
 * as an expense account). No company had a retained-earnings or opening-balance
 * equity account, so a fiscal close was impossible in most of them.
 *
 * This registry is the one definition of each system account (code, name,
 * type). `ensureSystemAccounts` creates the missing ones idempotently:
 *   - an account that already has the code is kept exactly as it is, even when
 *     its name or type differs (historical lines may depend on it); the
 *     difference is reported by `diagnoseSystemAccounts` for a reviewed fix;
 *   - a soft-deleted account with the code is reported, not resurrected;
 *   - an active account with the registry name but another code is reused by
 *     name and reported, never duplicated;
 *   - inserts use ON CONFLICT DO NOTHING on both unique keys, so concurrent or
 *     repeated runs cannot create duplicates.
 */
import { sql } from "drizzle-orm";

import { db, type DbTransaction } from "../../../db";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { runWithDatabaseMaintenanceScope } from "../../security/databaseScopeRuntimeContext";
import { runInCompanyPostingScope } from "../scheduledPostingScope";
import { isRentalPostingAccountCode } from "../unifiedAccountingFoundation";
import { ledgerPostingLeafCondition } from "../postableLedgerAccountPolicy";
import {
  PREPAID_EXPENSE_ACCOUNT_CODE,
  isGeneralPrepaidLegacyName,
  isUsableGeneralPrepaidAccount,
} from "./prepaidExpenseSystemAccount";
import { statusForSameNamedSystemAccount } from "./systemAccountNameStatus";
import type { SystemAccountDefinition } from "./systemAccountsTypes";
export type { SystemAccountDefinition } from "./systemAccountsTypes";
import { SYSTEM_ACCOUNTS } from "./systemAccountsHelpers";
export { SYSTEM_ACCOUNTS } from "./systemAccountsHelpers";

const BY_CODE = new Map(SYSTEM_ACCOUNTS.map((definition) => [definition.code, definition]));

export function systemAccountDefinition(code: string): SystemAccountDefinition | undefined {
  return BY_CODE.get(code);
}

/**
 * Codes that posting code resolves an account by (wave 18 B): every registry
 * code, every RETAIL-* code, and the codes other writers look up literally.
 * The ledger editor refuses re-coding an account to or from one of them, so a
 * user edit cannot make a posting path pick another account or lose its own.
 */
const CODE_RESOLVED_OUTSIDE_REGISTRY: ReadonlySet<string> = new Set([
  "PAYROLL_DEPOSIT_EXPENSE",
  "PAYROLL_DEDUCTION_RECOVERY",
  "SHOP-RENT-EXP",
  "ACCR-RENT-PAY",
  "RENT-INC",
  "DEF-RENT-REV",
  "TRANSFER-CLEARING",
  "SP-PAYDDC",
  "SP-PREEXP",
  "SP-IC",
  "SP-HADI-IC",
]);

export function isSystemResolvedAccountCode(code: string | null | undefined): boolean {
  const normalized = (code ?? "").trim().toUpperCase();
  if (!normalized) return false;
  return (
    BY_CODE.has(normalized) ||
    normalized.startsWith("RETAIL-") ||
    CODE_RESOLVED_OUTSIDE_REGISTRY.has(normalized) ||
    isRentalPostingAccountCode(normalized)
  );
}

type Executor = typeof db | DbTransaction;

interface ExistingRow {
  id: number;
  code: string;
  name: string;
  account_type: string;
  deleted: boolean;
  active: boolean;
  sub_type: string | null;
  posting_leaf: boolean;
  role_names?: string[];
}

export type SystemAccountStatus =
  | { code: string; state: "ok"; accountId: number }
  | { code: string; state: "created"; accountId: number }
  | { code: string; state: "type_differs"; accountId: number; expectedType: string; actualType: string }
  | { code: string; state: "deleted"; accountId: number }
  | { code: string; state: "reused_by_name"; accountId: number; actualCode: string }
  | { code: string; state: "missing" };

async function existingAccounts(executor: Executor, companyId: number): Promise<ExistingRow[]> {
  const names = sql.join(
    SYSTEM_ACCOUNTS.map((definition) => sql`${definition.name}`),
    sql`, `
  );
  const result = await executor.execute<ExistingRow & Record<string, unknown>>(sql`
    WITH rename_roles AS (
      SELECT record_id, array_agg(DISTINCT changes->'name'->>'old') AS role_names
      FROM audit_log
      WHERE company_id = ${companyId} AND table_name = 'ledger_accounts' AND action = 'update'
        AND changes->'name'->>'old' IN (${names})
      GROUP BY record_id
    )
    SELECT ledger_accounts.id, ledger_accounts.code, ledger_accounts.name, ledger_accounts.account_type,
           (ledger_accounts.deleted_at IS NOT NULL) AS deleted, ledger_accounts.active, ledger_accounts.sub_type,
           (${ledgerPostingLeafCondition(companyId)}) AS posting_leaf, r.role_names
      FROM ledger_accounts
      LEFT JOIN rename_roles r ON r.record_id = ledger_accounts.id
     WHERE ledger_accounts.company_id = ${companyId}
       AND (ledger_accounts.code IN (${sql.join(
         SYSTEM_ACCOUNTS.map((definition) => sql`${definition.code}`),
         sql`, `
       )}) OR (ledger_accounts.deleted_at IS NULL AND (
       ledger_accounts.name IN (${names}) OR r.record_id IS NOT NULL
       OR LOWER(TRIM(ledger_accounts.name)) IN ('prepaid expense', 'prepaid expenses')
     )))
  `);
  return result.rows;
}

function statusFor(definition: SystemAccountDefinition, rows: ExistingRow[]): SystemAccountStatus {
  const byCode = rows.find((row) => row.code === definition.code);
  if (byCode) {
    if (byCode.deleted) return { code: definition.code, state: "deleted", accountId: byCode.id };
    if (byCode.account_type !== definition.accountType) {
      return {
        code: definition.code,
        state: "type_differs",
        accountId: byCode.id,
        expectedType: definition.accountType,
        actualType: byCode.account_type,
      };
    }
    return { code: definition.code, state: "ok", accountId: byCode.id };
  }
  const byName = rows.filter(
    (row) => !row.deleted && (row.name === definition.name || row.role_names?.includes(definition.name))
  );
  if (byName.length > 1) {
    throw new Error(
      `Multiple ledgers match system account role ${definition.code}; refusing to create another account.`
    );
  }
  if (byName[0]) return statusForSameNamedSystemAccount(definition, byName[0]);
  if (definition.code === PREPAID_EXPENSE_ACCOUNT_CODE) {
    const legacy = rows.filter((row) => isGeneralPrepaidLegacyName(row.name) && isUsableGeneralPrepaidAccount(row));
    if (legacy.length > 1)
      throw new Error("Multiple general prepaid expense ledgers exist; select the correct account explicitly.");
    if (legacy.length === 1) return statusForSameNamedSystemAccount(definition, legacy[0]);
    // A dedicated supplier-partner container reserve is not a general prepaid expense account.
  }
  return { code: definition.code, state: "missing" };
}

/** Read-only: the state of every registry account for one company. */
export async function diagnoseSystemAccounts(executor: Executor, companyId: number): Promise<SystemAccountStatus[]> {
  const rows = await existingAccounts(executor, companyId);
  return SYSTEM_ACCOUNTS.map((definition) => statusFor(definition, rows));
}

/**
 * Creates the missing accounts among `codes` (default: the required ones) for a
 * company and returns each one's state. Existing accounts are never changed.
 */
export async function ensureSystemAccounts(
  executor: Executor,
  companyId: number,
  codes: readonly string[] = SYSTEM_ACCOUNTS.filter((definition) => definition.required).map((d) => d.code)
): Promise<SystemAccountStatus[]> {
  const definitions = codes.map((code) => {
    const definition = BY_CODE.get(code);
    if (!definition) throw new Error("Unknown system account code");
    return definition;
  });
  const before = await existingAccounts(executor, companyId);
  const statuses: SystemAccountStatus[] = [];
  for (const definition of definitions) {
    const status = statusFor(definition, before);
    if (status.state !== "missing") {
      statuses.push(status);
      continue;
    }
    const inserted = await executor.execute<{ id: number } & Record<string, unknown>>(sql`
      INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type, active, is_hidden)
      VALUES (${companyId}, ${definition.code}, ${definition.name}, ${definition.accountType},
              ${definition.subType ?? null}, true, false)
      ON CONFLICT DO NOTHING
      RETURNING id
    `);
    const id = (inserted.rows[0] as { id: number } | undefined)?.id;
    if (id) {
      statuses.push({ code: definition.code, state: "created", accountId: id });
    } else {
      // A concurrent run created it (or a same-named account appeared): report what exists now.
      statuses.push(statusFor(definition, await existingAccounts(executor, companyId)));
    }
  }
  return statuses;
}

/**
 * Creates the required system accounts for every company. Runs on every boot
 * (production skips the ordered migration pass), one transaction per company.
 * Phase 19 (B): the companies are listed in the process-owned maintenance
 * scope, and each company's accounts are created in that company's tenant
 * scope (maintenance off), so the closed-period guard and the opening lock
 * apply. Provisioning writes no voucher line and no opening (new accounts
 * carry a zero opening), so a closed period does not stop it. Existing accounts
 * are never changed; a failure is logged and retried on the next boot.
 */
export async function ensureRequiredSystemAccountsForAllCompanies(): Promise<void> {
  const companyRows = await runWithDatabaseMaintenanceScope("system-account-provisioning", () =>
    db.execute<{ id: number } & Record<string, unknown>>(sql`SELECT id FROM companies ORDER BY id`)
  );
  let created = 0;
  let failed = 0;
  for (const { id } of companyRows.rows) {
    try {
      const statuses = await runInCompanyPostingScope(id, () => db.transaction((tx) => ensureSystemAccounts(tx, id)));
      created += statuses.filter((status) => status.state === "created").length;
    } catch (error) {
      failed += 1;
      logger.error("[startup] System account provisioning failed for a company", {
        companyId: id,
        error: getErrorMessage(error),
      });
    }
  }
  logger.info(
    `[startup] ✓ Required system accounts ensured (${companyRows.rows.length} companies, ${created} created, ${failed} failed)`
  );
}
