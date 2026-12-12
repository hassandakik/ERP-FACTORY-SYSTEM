import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import {
  customerOwnedLinePredicate,
  higherPriorityTargetsAbsent,
  intLiteral,
  type PartyTargetColumn,
} from "../../accounting/balances/partyLineRules";
import { HADI_ERP_RENT_MERGE } from "../../rental/hadiRentExpenseConsolidation";
import {
  ReportSourceError,
  type ReportSourceDescriptor,
  type ReportSourceRequest,
} from "@shared/reportBuilder/dataSources";
import { readAccountBalances } from "./accountBalanceSource";
import { buildStatementRows, type StatementLine } from "./statementRows";
const fields = {
  ledger: "ledger_account_id",
  bank: "bank_account_id",
  fixedAsset: "fixed_asset_id",
  supplier: "supplier_id",
  employee: "employee_id",
  factorySupplier: "factory_supplier_id",
} as const;
export const ACCOUNT_STATEMENT_DESCRIPTOR: ReportSourceDescriptor = {
  id: "account-statement",
  label: "Canonical posted account statement",
  basis: "posted-ledger-usd",
  notes: "One account, opening and closing rows, chronological posted net movements; debit positive USD.",
  columns: [
    ...["companyId", "recordId", "accountId"].map((key) => ({ key, type: "integer" as const, nullable: false })),
    ...["accountKind", "accountName", "rowKind", "currency"].map((key) => ({
      key,
      type: "text" as const,
      nullable: false,
    })),
    ...["entryId", "voucherId"].map((key) => ({ key, type: "integer" as const, nullable: true })),
    { key: "bookedDate", type: "date", nullable: true },
    ...["voucherNumber", "voucherType", "description", "narration"].map((key) => ({
      key,
      type: "text" as const,
      nullable: true,
    })),
    ...["debit", "credit", "runningBalance"].map((key) => ({ key, type: "decimal" as const, nullable: false })),
  ],
};
/** One explicit account and an as-of date, with room for opening and closing rows. */
function statementSelection(request: ReportSourceRequest, remaining: number) {
  const kind = request.accountKind,
    id = request.recordIds?.[0],
    asOf = request.asOf;
  if (!kind || !id || !asOf || request.recordIds?.length !== 1)
    throw new ReportSourceError("INVALID_REQUEST", "Explicit statement account required");
  if (remaining < 2) throw new ReportSourceError("SOURCE_LIMIT", "Statement requires opening and closing rows");
  return { kind, id, asOf };
}
export async function readAccountStatement(
  tx: DatabaseOrTransaction,
  request: ReportSourceRequest,
  companyId: number,
  remaining: number
) {
  const { kind, id, asOf } = statementSelection(request, remaining);
  const [account] = await readAccountBalances(tx, { ...request, source: "account-balances" }, companyId);
  const column = kind === "customer" ? null : (fields[kind] as PartyTargetColumn);
  let predicate =
    kind === "customer"
      ? sql.raw(customerOwnedLinePredicate("ve", intLiteral(companyId), intLiteral(id)))
      : sql`ve.${sql.identifier(column!)} = ${id} AND ${sql.raw(higherPriorityTargetsAbsent("ve", column!))}`;
  if (kind === "ledger" && companyId === HADI_ERP_RENT_MERGE.companyId && id === HADI_ERP_RENT_MERGE.targetLedgerId) {
    const legacy = HADI_ERP_RENT_MERGE.legacyLedgerId;
    predicate = sql`(${predicate} OR (ve.ledger_account_id = ${legacy} AND EXISTS (
      SELECT 1 FROM ledger_accounts a WHERE a.id = ${legacy} AND a.company_id = ${companyId}
      AND a.active = false AND a.is_hidden = true AND a.deleted_at IS NULL AND COALESCE(a.opening_balance,0)=0
      AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.company_id = a.company_id AND c.ledger_account_id = a.id)
    )))`;
  }
  const result = await tx.execute<StatementLine & Record<string, unknown>>(sql`
    SELECT ve.id AS "entryId", v.id AS "voucherId", COALESCE(v.effective_date,v.voucher_date)::text AS "bookedDate",
      v.voucher_number AS "voucherNumber", v.voucher_type AS "voucherType", v.description, ve.narration,
      (COALESCE(ve.debit_amount,0)-COALESCE(ve.credit_amount,0))::text AS net
    FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
    WHERE v.company_id = ${companyId} AND ve.company_id = ${companyId} AND v.deleted_at IS NULL AND v.optional = false
      AND COALESCE(v.effective_date,v.voucher_date) <= ${asOf}::date
      ${request.from ? sql`AND COALESCE(v.effective_date,v.voucher_date) >= ${request.from}::date` : sql``}
      AND (${predicate})
    ORDER BY COALESCE(v.effective_date,v.voucher_date), ve.id LIMIT ${remaining - 1}
  `);
  if (result.rows.length > remaining - 2) throw new ReportSourceError("SOURCE_LIMIT", "Statement exceeds row budget");
  return buildStatementRows(account, result.rows, request.from ?? null, asOf);
}
