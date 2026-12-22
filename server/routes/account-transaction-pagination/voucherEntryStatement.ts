import { pool } from "../../db";
import { withPropertiesRentalStatementNames } from "../../services/rental/rentalVoucherTenantRead";
import { ledgerStatementCte, ledgerStatementChunk } from "./ledgerStatementQueries";
import { higherPriorityTargetsAbsent } from "../../services/accounting/balances/partyLineRules";
import type {
  AccountKind,
  ContinuousStatementMeta,
  ContinuousWindow,
  DateContext,
  Pagination,
  StatementPage,
  StatementQueryResult,
} from "./_helpers";
import { buildPageResponse, continuousMeta } from "./_helpers";
import { toMoney } from "../../lib/money";
import { consolidatedHadiRentLedgerPredicate } from "../../services/rental/hadiRentExpenseConsolidation";
import { resolveVoucherEntryStatementCursor } from "./resolveVoucherEntryStatementCursor";
import { buildVoucherEntryStatementPage } from "./buildVoucherEntryStatementPage";

export function genericFilteredCte(
  kind: AccountKind,
  accountId: number,
  companyId: number | undefined,
  dates: DateContext
) {
  const columnByKind: Record<AccountKind, string> = {
    ledger: "ledger_account_id",
    bank: "bank_account_id",
    "fixed-asset": "fixed_asset_id",
    supplier: "supplier_id",
    employee: "employee_id",
  };
  const column = columnByKind[kind];
  const values: unknown[] = [accountId];
  const bind = (value: unknown): string => {
    values.push(value);
    return `$${values.length}`;
  };
  const ledgerMatch = consolidatedHadiRentLedgerPredicate(
    `ve.${column}`,
    "$1",
    companyId,
    kind === "ledger" ? accountId : -1
  );
  const conditions = [ledgerMatch, "v.optional = false", "v.deleted_at IS NULL"];
  // A supplier lists the lines the balance engine attributes to it (wave 13).
  if (kind === "supplier") conditions.push(higherPriorityTargetsAbsent("ve", "supplier_id"));
  if (companyId) conditions.push(`v.company_id = ${bind(companyId)}`);
  if (dates.rawStart) {
    conditions.push(`COALESCE(v.effective_date::date, v.voucher_date::date) >= ${bind(dates.rawStart)}::date`);
  }
  if (dates.effectiveEndDate) {
    conditions.push(`COALESCE(v.effective_date::date, v.voucher_date::date) <= ${bind(dates.effectiveEndDate)}::date`);
  }
  const baseFrom = `FROM voucher_entries ve JOIN vouchers v ON ve.voucher_id = v.id WHERE ${conditions.join(" AND ")}`;

  if (kind === "ledger") {
    return {
      column,
      values,
      baseFrom,
      ledgerMatch,
      order: "sort_date ASC, sort_id ASC",
      cte: ledgerStatementCte(baseFrom),
    };
  }

  return {
    column,
    values,
    baseFrom,
    ledgerMatch,
    order: "sort_date ASC, sort_id ASC, sort_entry_id ASC",
    cte: `filtered AS (
      SELECT
        ve.id AS "entryId",
        ve.voucher_id AS "voucherId",
         ve.debit_amount AS "debitAmount",
         ve.credit_amount AS "creditAmount",
         ve.transaction_currency AS "transactionCurrency",
         ve.transaction_debit_amount AS "transactionDebitAmount",
         ve.transaction_credit_amount AS "transactionCreditAmount",
         ve.base_debit_amount AS "baseDebitAmount",
         ve.base_credit_amount AS "baseCreditAmount",
         ve.historical_exchange_rate AS "historicalExchangeRate",
         ve.rate_convention AS "rateConvention",
        ve.narration,
        v.voucher_number AS "voucherNumber",
        v.voucher_type AS "voucherType",
        COALESCE(v.effective_date::date, v.voucher_date::date)::text AS "voucherDate",
        v.description AS "voucherDescription",
        v.created_at::text AS "createdAt",
        v.company_id AS "companyId",
        v.currency,
        COALESCE(v.effective_date::date, v.voucher_date::date) AS sort_date,
        v.id AS sort_id,
        ve.id AS sort_entry_id
      ${baseFrom}
    )`,
  };
}

export async function loadVoucherPrePeriodNet(options: {
  accountId: number;
  companyId?: number;
  column: string;
  dates: DateContext;
}): Promise<number> {
  const { accountId, companyId, column, dates } = options;
  if (!dates.rawStart) return 0;
  const ledgerMatch = consolidatedHadiRentLedgerPredicate(
    `ve.${column}`,
    "$1",
    companyId,
    column === "ledger_account_id" ? accountId : -1
  );
  const preValues: unknown[] = [accountId];
  let companyCondition = "";
  if (companyId) {
    preValues.push(companyId);
    companyCondition = `AND v.company_id = $${preValues.length}`;
  }
  preValues.push(dates.rawStart);
  const preResult = await pool.query(
    `SELECT COALESCE(
       SUM(ve.debit_amount::numeric - ve.credit_amount::numeric),
       0
     )::text AS net
     FROM voucher_entries ve
     JOIN vouchers v ON v.id = ve.voucher_id
     WHERE ${ledgerMatch}
       AND ${column === "supplier_id" ? higherPriorityTargetsAbsent("ve", "supplier_id") : "TRUE"}
       AND v.optional = false
       AND v.deleted_at IS NULL
       ${companyCondition}
       AND COALESCE(v.effective_date::date, v.voucher_date::date) < $${preValues.length}::date`,
    preValues
  );
  return toMoney(preResult.rows[0]?.net).toNumber();
}

export async function runVoucherEntryStatement(options: {
  kind: AccountKind;
  accountId: number;
  companyId?: number;
  pagination: Pagination;
  dates: DateContext;
  continuous?: ContinuousWindow;
}): Promise<StatementPage> {
  const { kind, accountId, companyId, pagination, dates, continuous } = options;
  const { cte, values, order, column, baseFrom, ledgerMatch } = genericFilteredCte(kind, accountId, companyId, dates);
  const baseCount = values.length;
  const count = kind === "ledger" ? "COUNT(DISTINCT ve.voucher_id)" : "COUNT(*)";
  const summaryQuery = `SELECT ${count}::int AS total,
    COALESCE(SUM(ve.debit_amount), 0)::text AS "debitTotal",
    COALESCE(SUM(ve.credit_amount), 0)::text AS "creditTotal"
    ${baseFrom}`;

  if (continuous) {
    const { scope, cursor, chunkValues, cursorCondition, limitParam } = resolveVoucherEntryStatementCursor(
      kind,
      accountId,
      companyId,
      dates,
      continuous,
      values
    );
    const chunkQuery =
      kind === "ledger"
        ? ledgerStatementChunk(baseFrom, ledgerMatch, cursorCondition, limitParam)
        : `WITH ${cte}
      SELECT * FROM filtered
      WHERE ${cursorCondition}
      ORDER BY ${order}
      LIMIT ${limitParam}`;

    let chunkResult: StatementQueryResult;
    let meta: ContinuousStatementMeta;
    if (cursor) {
      chunkResult = await pool.query(chunkQuery, chunkValues);
      meta = cursor.meta;
    } else {
      const [firstChunkResult, summaryResult, prePeriodNet] = await Promise.all([
        pool.query(chunkQuery, chunkValues),
        pool.query(summaryQuery, values),
        loadVoucherPrePeriodNet({ accountId, companyId, column, dates }),
      ]);
      chunkResult = firstChunkResult;
      meta = continuousMeta(summaryResult.rows[0], prePeriodNet);
    }

    chunkResult = { ...chunkResult, rows: await withPropertiesRentalStatementNames(companyId, chunkResult.rows) };
    return buildVoucherEntryStatementPage({ cursor, scope }, chunkResult, continuous, kind, meta, dates).value;
  }

  const pageValues = [...values, pagination.limit, pagination.offset];
  const pageQuery = `WITH ${cte}
    SELECT *
    FROM filtered
    ORDER BY ${order}
    LIMIT $${baseCount + 1} OFFSET $${baseCount + 2}`;
  const precedingQuery =
    pagination.offset === 0
      ? null
      : `WITH ${cte}
         SELECT COALESCE(
           SUM(previous."debitAmount"::numeric - previous."creditAmount"::numeric),
           0
         )::text AS net
         FROM (
           SELECT * FROM filtered ORDER BY ${order} LIMIT $${baseCount + 1}
         ) previous`;

  const [pageResult, summaryResult, precedingResult, prePeriodNet] = await Promise.all([
    pool.query(pageQuery, pageValues),
    pool.query(summaryQuery, values),
    precedingQuery
      ? pool.query(precedingQuery, [...values, pagination.offset])
      : Promise.resolve({ rows: [{ net: "0" }] }),
    loadVoucherPrePeriodNet({ accountId, companyId, column, dates }),
  ]);
  const rows = pageResult.rows.map(({ sort_date: _date, sort_id: _id, sort_entry_id: _entry, ...row }) => row);
  return buildPageResponse(
    await withPropertiesRentalStatementNames(companyId, rows),
    summaryResult.rows[0],
    toMoney(precedingResult.rows[0]?.net).toNumber(),
    prePeriodNet,
    pagination,
    dates
  );
}
