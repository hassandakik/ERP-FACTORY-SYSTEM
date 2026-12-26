import {
  findLedgerAccountByRoleName,
  findVerifiedLedgerAccountByRole,
} from "../../../services/accounting/ledgerRoleIdentity";
import type { DbTransaction } from "../../../db";
import type { Request } from "express";
import { ledgerAccounts } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { logger } from "../../../lib/logger";
import { canonicalHadiRentExpenseName } from "../../../services/rental/hadiRentExpenseConsolidation";
import { RENTAL_ACCOUNT_PREFIXES_BY_ROLE } from "../../../services/accounting/unifiedAccountingFoundation";

export type RentalModule = "PROPERTIES" | "ERP" | "FACTORY";

export function getCompanyId(req: Request): number | null {
  return req.session.currentCompanyId ?? null;
}

/**
 * These single-purpose rent control accounts must remain discoverable after
 * their display names are edited in Accounts Overview. The role-specific
 * prefixes include both historic spellings; they are NOT used for shop rent
 * expenses or incomes, which can legitimately be separate accounts by name.
 */
const RENAMABLE_RENT_CONTROL_PREFIXES: readonly (readonly string[])[] = [
  RENTAL_ACCOUNT_PREFIXES_BY_ROLE.accruedRentPayable,
  RENTAL_ACCOUNT_PREFIXES_BY_ROLE.advanceRentPaid,
  RENTAL_ACCOUNT_PREFIXES_BY_ROLE.prepaidRent,
  RENTAL_ACCOUNT_PREFIXES_BY_ROLE.deferredRentRevenue,
  RENTAL_ACCOUNT_PREFIXES_BY_ROLE.tenantDepositLiability,
  RENTAL_ACCOUNT_PREFIXES_BY_ROLE.securityDepositAsset,
];

/**
 * The two reviewed Lebanon guarantees were paid OUT against a liability,
 * not received from a tenant. Do not silently use the unrelated collection
 * ledger when applying or refunding these old vouchers.
 */
async function refuseOutgoingGuaranteeTx(tx: DbTransaction, companyId: number, contractId: number) {
  if (companyId !== 13 || (contractId !== 60 && contractId !== 61)) return;
  const originalVoucherId = contractId === 60 ? 23701 : 23700;
  const original = await tx.execute(sql`
    SELECT 1 FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id
    WHERE v.company_id = ${companyId} AND v.id = ${originalVoucherId}
      AND v.deleted_at IS NULL AND v.optional = false
      AND e.ledger_account_id = 4935 AND e.debit_amount > 0
  `);
  if (original.rows.length) {
    throw new Error(
      `Historical guarantee voucher #${originalVoucherId} is an outgoing deposit, not a tenant receipt. Review its accounting before applying or refunding it.`
    );
  }
}

/** The one live account whose stable code has this role; several are for a person to choose from. */
async function findControlAccountByCodeTx(
  tx: DbTransaction,
  companyId: number,
  codePrefix: string,
  prefixes: readonly string[]
) {
  const conditions = sql.join(
    prefixes.map(
      (prefix) => sql`(upper(btrim(${ledgerAccounts.code})) = ${prefix}
      OR upper(btrim(${ledgerAccounts.code})) LIKE ${`${prefix}-%`})`
    ),
    sql` OR `
  );
  const byCode = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt), sql`(${conditions})`));
  if (byCode.length > 1) {
    throw new Error(
      `More than one live rental control account matches ${codePrefix}; select the correct account before posting.`
    );
  }
  return byCode[0];
}

/**
 * Resolves single-purpose controls by stable code before considering legacy
 * names, so a display-name edit cannot redirect a posting. Never retypes,
 * renames or restores an existing ledger account.
 */
export async function findOrCreateLedgerAccount(
  tx: DbTransaction,
  companyId: number,
  name: string,
  accountType: "Income" | "Liability" | "Indirect Expense" | "Indirect Income" | "Intercompany" | "Asset",
  codePrefix: string,
  subType?: string,
  historicalGuaranteeContractId?: number
): Promise<number> {
  if (historicalGuaranteeContractId !== undefined && codePrefix === "TENANT-DEP") {
    await refuseOutgoingGuaranteeTx(tx, companyId, historicalGuaranteeContractId);
  }
  // An archived company-1 Lubumbashi rent account is never revived by a late posting.
  name = canonicalHadiRentExpenseName(companyId, name, codePrefix);
  const prefixes = RENAMABLE_RENT_CONTROL_PREFIXES.find((group) => group.includes(codePrefix));
  // Stable control-account identity wins even if the old name is reused.
  // Legacy distinct rent income/expense accounts retain distinct role names, including audited renames.
  let account = await findVerifiedLedgerAccountByRole(tx, companyId, name);
  if (!account && prefixes) {
    account = await findControlAccountByCodeTx(tx, companyId, codePrefix, prefixes);
  }
  if (!account) {
    account = await findLedgerAccountByRoleName(tx, companyId, name);
  }

  if (!account) {
    // Race-safe: a concurrent creator may win the unique company/name index.
    const code = `${codePrefix}-${Date.now()}`;
    await tx.execute(sql`
      INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type, active)
      VALUES (${companyId}, ${code}, ${name}, ${accountType}, ${subType ?? null}, true)
      ON CONFLICT (company_id, name) WHERE deleted_at IS NULL DO NOTHING
    `);
    account = await findLedgerAccountByRoleName(tx, companyId, name);
  }
  if (!account) throw new Error(`Ledger account "${name}" could not be found or created`);
  // Rent controls are balance-sheet accounts. Reusing a retired or retyped
  // account would silently misstate real payable/prepaid balances. Refuse the
  // posting; do not auto-restore, rename or change any historic ledger row.
  const isRentControl = RENAMABLE_RENT_CONTROL_PREFIXES.some((group) => group.includes(codePrefix));
  if (isRentControl && (!account.active || account.accountType !== accountType)) {
    throw new Error(
      `RENTAL_CONTROL_ACCOUNT_INVALID: ${name} (account #${account.id}) is inactive or not a ${accountType}`
    );
  }
  if (account.accountType !== accountType || (subType !== undefined && account.subType !== subType)) {
    logger.warn("[rental] existing ledger account has another type; used as it is (not retyped)", {
      companyId,
      accountId: account.id,
      name,
      accountType: account.accountType,
      expectedAccountType: accountType,
      subType: account.subType,
      expectedSubType: subType ?? null,
    });
  }
  return account.id;
}

// ── Auto-transfer helper ──────────────────────────────────────────────────────
// Called after a payment is committed. Looks up the auto-transfer config for
// this company/module and, if enabled, posts two vouchers (one per company)
// using the same TRANSFER-CLEARING pattern as /api/simple-company-transfer.
