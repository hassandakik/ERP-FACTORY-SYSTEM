/**
 * The posted voucher lines the balance engine reads, summed per raw target
 * before they are attributed to a party.
 *
 * Each line is reduced to the first target it names in the engine's priority
 * order (partyLineRules.ts). Summing those targets first means the account and
 * customer-link lookups run once per target instead of once per line; every
 * amount is an exact numeric sum, so the totals are the same.
 */
import { sql, type SQL } from "drizzle-orm";
import { HADI_ERP_RENT_MERGE } from "../../rental/hadiRentExpenseConsolidation";
import type { BalanceRowKind, BalanceScope } from "./ledgerBalanceEngineLiveVouchersOf";

/** The voucher-line column that names each kind of party, other than a customer. */
const TARGET_COLUMN = {
  ledger: "ledger_account_id",
  missingAccount: "ledger_account_id",
  bank: "bank_account_id",
  fixedAsset: "fixed_asset_id",
  supplier: "supplier_id",
  employee: "employee_id",
  factorySupplier: "factory_supplier_id",
} as const satisfies Partial<Record<BalanceRowKind, string>>;

function inIds(column: SQL, ids: readonly number[]): SQL {
  return sql`${column} IN (${sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `
  )})`;
}

/**
 * Lines (alias `ve`) that can belong to the requested ids. It only narrows what
 * is read, through the target column indexes: a line kept here may still belong
 * to a target of higher priority, and the engine's own scope filter decides.
 * Needs the `customer_links` CTE.
 */
export function requestedTargetLines(scope: Pick<BalanceScope, "companyId" | "kind" | "ids">): SQL {
  const { kind, ids } = scope;
  if (!ids?.length || !kind || kind === "unassigned") return sql``;
  if (kind === "customer") {
    return sql` AND (${inIds(sql`ve.customer_id`, ids)} OR ve.ledger_account_id = ANY (ARRAY(
      SELECT owned.ledger_account_id FROM customer_links owned WHERE ${inIds(sql`owned.customer_id`, ids)}
    )))`;
  }
  // The retired rent account's lines are shown on the account it was merged into.
  const mergedRent =
    kind === "ledger" &&
    scope.companyId === HADI_ERP_RENT_MERGE.companyId &&
    ids.includes(HADI_ERP_RENT_MERGE.targetLedgerId);
  const read = mergedRent ? [...ids, HADI_ERP_RENT_MERGE.legacyLedgerId] : ids;
  return sql` AND ${inIds(sql.raw(`ve.${TARGET_COLUMN[kind]}`), read)}`;
}

/**
 * CTE bodies `lines` and `posted`: the lines matching `where` (aliases `ve`
 * and `v`) and their totals per raw target.
 */
export function postedLineTotalsCtes(input: {
  bookedOn: SQL;
  where: SQL;
  /** Conditions on `l.booked_on`. */
  beforeFrom: SQL;
  inPeriod: SQL;
}): SQL {
  // OFFSET 0 keeps the grouping on the two derived columns. Merged into the
  // outer query, PostgreSQL estimates a group per combination of the seven
  // target columns and sorts every line on disk instead of hashing.
  return sql`lines AS (
      SELECT CASE
               WHEN ve.ledger_account_id IS NOT NULL THEN 'ledger'
               WHEN ve.bank_account_id IS NOT NULL THEN 'bank'
               WHEN ve.fixed_asset_id IS NOT NULL THEN 'fixedAsset'
               WHEN ve.supplier_id IS NOT NULL THEN 'supplier'
               WHEN ve.employee_id IS NOT NULL THEN 'employee'
               WHEN ve.factory_supplier_id IS NOT NULL THEN 'factorySupplier'
               WHEN ve.customer_id IS NOT NULL THEN 'customer'
               ELSE 'unassigned'
             END AS target_kind,
             COALESCE(ve.ledger_account_id, ve.bank_account_id, ve.fixed_asset_id, ve.supplier_id, ve.employee_id,
                      ve.factory_supplier_id, ve.customer_id) AS target_id,
             COALESCE(ve.debit_amount, 0) - COALESCE(ve.credit_amount, 0) AS net,
             COALESCE(ve.base_debit_amount, ve.debit_amount, 0) - COALESCE(ve.base_credit_amount, ve.credit_amount, 0)
               AS base_net,
             ${input.bookedOn} AS booked_on
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id
       WHERE ${input.where}
      OFFSET 0
    ), posted AS (
      SELECT l.target_kind, l.target_id,
             SUM(l.net) FILTER (WHERE ${input.beforeFrom}) AS carried,
             SUM(GREATEST(l.net, 0)) FILTER (WHERE ${input.inPeriod}) AS period_debit,
             SUM(GREATEST(-l.net, 0)) FILTER (WHERE ${input.inPeriod}) AS period_credit,
             SUM(l.base_net) AS base_net
        FROM lines l
       GROUP BY l.target_kind, l.target_id
    )`;
}
