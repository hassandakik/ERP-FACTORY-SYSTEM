import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { customerLinksCte } from "../../accounting/balances/ledgerBalanceEngineLiveVouchersOf";
import type { ReportAccountIdentity, ReportAccountKind } from "@shared/reportBuilder/dataSources";
import type { AccountPickerRow } from "@shared/reportBuilder/accountGroups";
import { TemplateError } from "../templateAccess";

interface Master {
  table: string;
  name: string;
  code: string;
  type: string;
  active: string;
  link: string;
  visible: string;
}
// All SQL fragments are server-owned constants. Search text and account IDs are parameters.
const MASTERS: Record<ReportAccountKind, Master> = {
  ledger: {
    table: "ledger_accounts",
    name: "t.name",
    code: "t.code",
    type: "t.account_type",
    active: "t.active",
    link: "NULL::integer",
    visible:
      "t.deleted_at IS NULL AND t.is_hidden IS NOT TRUE AND NOT EXISTS (SELECT 1 FROM customer_links cl WHERE cl.ledger_account_id = t.id)",
  },
  bank: {
    table: "bank_accounts",
    name: "t.name",
    code: "t.code",
    type: "'Bank'",
    active: "t.active",
    link: "t.linked_ledger_id",
    visible: "t.deleted_at IS NULL",
  },
  fixedAsset: {
    table: "fixed_assets",
    name: "t.name",
    code: "t.code",
    type: "'Fixed Asset'",
    active: "t.active",
    link: "NULL::integer",
    visible: "t.deleted_at IS NULL",
  },
  supplier: {
    table: "suppliers",
    name: "t.legal_name",
    code: "t.code",
    type: "'Supplier'",
    active: "t.active",
    link: "t.ledger_account_id",
    visible: "t.deleted_at IS NULL",
  },
  employee: {
    table: "employees",
    name: "TRIM(CONCAT(t.first_name, ' ', t.last_name))",
    code: "t.code",
    type: "'Employee'",
    active: "t.active",
    link: "NULL::integer",
    visible: "t.deleted_at IS NULL",
  },
  factorySupplier: {
    table: "factory_suppliers",
    name: "t.name",
    code: "NULL::text",
    type: "'Factory Supplier'",
    active: "t.is_active",
    link: "NULL::integer",
    visible: "TRUE",
  },
  customer: {
    table: "customers",
    name: "t.legal_name",
    code: "t.code",
    type: "'Customer'",
    active: "t.active",
    link: "(SELECT cl.ledger_account_id FROM customer_links cl WHERE cl.customer_id = t.id LIMIT 1)",
    visible: "t.deleted_at IS NULL",
  },
};

interface ReadOptions {
  query?: string;
  after?: number;
  limit: number;
  ids?: readonly number[];
  includeInactive: boolean;
}
export async function readPickerAccounts(
  tx: DatabaseOrTransaction,
  companyId: number,
  accountKind: ReportAccountKind,
  options: ReadOptions
): Promise<AccountPickerRow[]> {
  const master = MASTERS[accountKind];
  if (!master) throw new TemplateError("INVALID_REQUEST", "Unsupported account type");
  if (options.ids && !options.ids.length) return [];
  const term = options.query?.trim().toLowerCase() ?? "";
  const result = await tx.execute<{
    accountId: number;
    name: string;
    code: string | null;
    accountType: string | null;
    active: boolean;
    linkedLedgerId: number | null;
  }>(sql`
    WITH ${customerLinksCte(companyId)}
    SELECT t.id AS "accountId", ${sql.raw(master.name)} AS name, ${sql.raw(master.code)} AS code,
      ${sql.raw(master.type)} AS "accountType", COALESCE(${sql.raw(master.active)}, false) AS active,
      ${sql.raw(master.link)} AS "linkedLedgerId"
    FROM ${sql.identifier(master.table)} t
    WHERE t.company_id = ${companyId} AND ${sql.raw(master.visible)}
      ${options.includeInactive ? sql`` : sql`AND ${sql.raw(master.active)} IS TRUE`}
      ${
        options.ids
          ? sql`AND t.id IN (${sql.join(
              options.ids.map((id) => sql`${id}`),
              sql`, `
            )})`
          : sql`AND t.id > ${options.after ?? 0}`
      }
      ${
        term
          ? sql`AND (strpos(lower(COALESCE(${sql.raw(master.name)}, '')), ${term}) > 0 OR
        strpos(lower(COALESCE(${sql.raw(master.code)}, '')), ${term}) > 0 OR strpos(t.id::text, ${term}) > 0)`
          : sql``
      }
    ORDER BY t.id LIMIT ${options.limit}
  `);
  return result.rows.map((row) => ({ ...row, companyId, accountKind }));
}

/** Exact selection validation, without fetching financial amounts. */
export async function verifyPickerMembers(
  tx: DatabaseOrTransaction,
  members: readonly ReportAccountIdentity[]
): Promise<void> {
  const batches = new Map<string, ReportAccountIdentity[]>();
  for (const member of members) {
    const key = member.companyId + ":" + member.accountKind;
    const batch = batches.get(key) ?? [];
    batch.push(member);
    batches.set(key, batch);
  }
  for (const batch of batches.values()) {
    const { companyId, accountKind } = batch[0];
    const ids = batch.map((a) => a.accountId);
    const rows = await readPickerAccounts(tx, companyId, accountKind, {
      ids,
      limit: ids.length + 1,
      includeInactive: true,
    });
    const found = new Set(rows.map((row) => row.accountId));
    if (rows.length !== ids.length || ids.some((id) => !found.has(id))) {
      throw new TemplateError("NOT_READY", "One or more selected canonical accounts are unavailable");
    }
  }
}
