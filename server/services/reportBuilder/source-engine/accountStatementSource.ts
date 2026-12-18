import Decimal from "decimal.js";
import { sql, type SQL } from "drizzle-orm";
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

function accountLinePredicate(kind: ReportSourceRequest["accountKind"], id: number, companyId: number): SQL {
  if (!kind) throw new Error("An account kind is required");
  const column = kind === "customer" ? null : (fields[kind] as PartyTargetColumn);
  let predicate =
    column === null
      ? sql.raw(customerOwnedLinePredicate("ve", intLiteral(companyId), intLiteral(id)))
      : sql`ve.${sql.identifier(column)} = ${id} AND ${sql.raw(higherPriorityTargetsAbsent("ve", column))}`;
  if (kind === "ledger" && companyId === HADI_ERP_RENT_MERGE.companyId && id === HADI_ERP_RENT_MERGE.targetLedgerId) {
    const legacy = HADI_ERP_RENT_MERGE.legacyLedgerId;
    predicate = sql`(${predicate} OR (ve.ledger_account_id = ${legacy} AND EXISTS (
      SELECT 1 FROM ledger_accounts a WHERE a.id = ${legacy} AND a.company_id = ${companyId}
      AND a.active = false AND a.is_hidden = true AND a.deleted_at IS NULL AND COALESCE(a.opening_balance,0)=0
      AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.company_id = a.company_id AND c.ledger_account_id = a.id)
    )))`;
  }
  return predicate;
}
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
  const predicate = accountLinePredicate(kind, id, companyId);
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

export interface BoundedAccountStatementPage {
  companyId: number;
  targetKind: "ledger" | "bank" | "customer" | "supplier";
  targetId: number;
  from: string;
  to: string;
  offset: number;
  currency: "USD";
  pageOpening: string;
  pageClosing: string;
  hasMore: boolean;
  rows: Array<{
    entryId: number;
    voucherId: number;
    bookedOn: string;
    debit: string;
    credit: string;
    runningBalance: string;
  }>;
}

/**
 * Bounded connector page over the same canonical attribution and balance
 * engine as the report-builder statement. Offset affects the page opening,
 * not the accounting period opening, and one extra row proves `hasMore`.
 */
export async function readBoundedAccountStatementPage(
  tx: DatabaseOrTransaction,
  input: {
    companyId: number;
    targetKind: "ledger" | "bank" | "customer" | "supplier";
    targetId: number;
    from: string;
    to: string;
    offset: number;
    limit: number;
  }
): Promise<BoundedAccountStatementPage> {
  const { pageOpening, scope } = await statementPageOpening(tx, input);
  const result = await tx.execute<
    {
      entry_id: number;
      voucher_id: number;
      booked_on: string;
      debit: string;
      credit: string;
    } & Record<string, unknown>
  >(sql`
    SELECT ve.id AS entry_id,v.id AS voucher_id,
      COALESCE(v.effective_date,v.voucher_date)::text AS booked_on,
      GREATEST(COALESCE(ve.debit_amount,0)-COALESCE(ve.credit_amount,0),0)::text AS debit,
      GREATEST(COALESCE(ve.credit_amount,0)-COALESCE(ve.debit_amount,0),0)::text AS credit
    FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id
    WHERE v.company_id=${input.companyId} AND ve.company_id=${input.companyId} AND ${scope}
    ORDER BY COALESCE(v.effective_date,v.voucher_date),ve.id
    OFFSET ${input.offset} LIMIT ${input.limit + 1}
  `);
  const selected = result.rows.slice(0, input.limit);
  let running = pageOpening;
  const rows = selected.map((row) => {
    running = running.plus(row.debit).minus(row.credit);
    return {
      entryId: Number(row.entry_id),
      voucherId: Number(row.voucher_id),
      bookedOn: row.booked_on,
      debit: new Decimal(row.debit).toFixed(2),
      credit: new Decimal(row.credit).toFixed(2),
      runningBalance: running.toFixed(2),
    };
  });
  return {
    companyId: input.companyId,
    targetKind: input.targetKind,
    targetId: input.targetId,
    from: input.from,
    to: input.to,
    offset: input.offset,
    currency: "USD",
    pageOpening: pageOpening.toFixed(2),
    pageClosing: running.toFixed(2),
    hasMore: result.rows.length > input.limit,
    rows,
  };
}

async function statementPageOpening(
  tx: DatabaseOrTransaction,
  input: Parameters<typeof readBoundedAccountStatementPage>[1]
) {
  const request: ReportSourceRequest = {
    source: "account-balances",
    companyIds: [input.companyId],
    accountKind: input.targetKind,
    recordIds: [input.targetId],
    from: input.from,
    asOf: input.to,
    maxRows: 1,
  };
  const [account] = await readAccountBalances(tx, request, input.companyId);
  if (!account || account.openingSideAssumed !== false || account.currency !== "USD") {
    throw new ReportSourceError("SOURCE_CONTRACT", "Statement opening is not exact USD evidence");
  }
  const predicate = accountLinePredicate(input.targetKind, input.targetId, input.companyId);
  const scope = sql`v.deleted_at IS NULL AND v.optional = false
    AND COALESCE(v.effective_date,v.voucher_date) >= ${input.from}::date
    AND COALESCE(v.effective_date,v.voucher_date) <= ${input.to}::date
    AND COALESCE(ve.debit_amount,0) <> COALESCE(ve.credit_amount,0)
    AND (${predicate})`;
  let pageOpening = new Decimal(String(account.opening));
  if (input.offset > 0) {
    const skipped = await tx.execute<{ net: string } & Record<string, unknown>>(sql`
      SELECT COALESCE(SUM(s.net),0)::text AS net FROM (
        SELECT COALESCE(ve.debit_amount,0)-COALESCE(ve.credit_amount,0) AS net
        FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id
        WHERE v.company_id=${input.companyId} AND ve.company_id=${input.companyId} AND ${scope}
        ORDER BY COALESCE(v.effective_date,v.voucher_date),ve.id
        LIMIT ${input.offset}
      ) s
    `);
    pageOpening = pageOpening.plus(skipped.rows[0]?.net ?? "0");
  }
  return { pageOpening, scope };
}
