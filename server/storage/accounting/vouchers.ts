import { pool } from "../../db";
import { consolidatedHadiRentLedgerPredicate } from "../../services/rental/hadiRentExpenseConsolidation";
import { higherPriorityTargetsAbsent } from "../../services/accounting/balances/partyLineRules";
import type { AccountStatementEntryRow, StatementQueryParams } from "./vouchersTypes";

/**
 * The balance engine's line ownership for the bank, fixed-asset and employee
 * statements (wave 18 C): `ownedOnly` lists exactly the lines the engine counts on the target,
 * so a line naming a ledger account and a bank is the ledger's only and the
 * statement foots to the engine's opening and closing.
 */
const BANK_OWNED_LINE = higherPriorityTargetsAbsent("ve", "bank_account_id");
const FIXED_ASSET_OWNED_LINE = higherPriorityTargetsAbsent("ve", "fixed_asset_id");
const EMPLOYEE_OWNED_LINE = higherPriorityTargetsAbsent("ve", "employee_id");

/**
 * The supplier's own lines, on the balance engine's attribution (wave 13): a
 * supplier-tagged line on a ledger account, bank or fixed asset belongs to
 * that account, so an account statement (`ownedOnly`) never lists a line the
 * account also counts. Without it every supplier-tagged line is returned: the
 * unified supplier ledger and the supplier-partner reconciliation read
 * supplier-tagged payable evidence on the SP payable accounts by design.
 */
const SUPPLIER_OWNED_LINE = higherPriorityTargetsAbsent("ve", "supplier_id");

export type { AccountStatementEntryRow };
export { createVoucher, getVoucherById, getVoucherEntriesByVoucher, getVouchersByDateRange } from "./voucherRecords";

export async function getVoucherEntriesByLedger(
  ledgerAccountId: number,
  startDate?: string,
  endDate?: string,
  companyId?: number
): Promise<AccountStatementEntryRow[]> {
  const params: StatementQueryParams = [ledgerAccountId];
  const ledgerMatch = consolidatedHadiRentLedgerPredicate("ve.ledger_account_id", "$1", companyId, ledgerAccountId);
  let dateFilters = "";
  if (startDate) {
    params.push(startDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) >= $" + params.length + "::date";
  }
  if (endDate) {
    params.push(endDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) <= $" + params.length + "::date";
  }
  // Scope to a specific company when provided. Without this, cross-company
  // vouchers (e.g. ERP-side intercompany entries that post to a factory
  // ledger account) would appear in the account statement, causing a
  // discrepancy against Net Position which only looks at the owner company.
  let companyFilter = "";
  if (companyId) {
    params.push(companyId);
    companyFilter = " AND v.company_id = $" + params.length;
  }

  // GROUP BY voucher so that a single voucher with multiple lines all posting
  // to the same ledger account appears as ONE row (with summed debit/credit),
  // not as one row per entry line.
  const result = await pool.query<AccountStatementEntryRow>(
    `SELECT
       v.id                                                        AS "voucherId",
       MIN(ve.id)                                                  AS "entryId",
       COALESCE(SUM(ve.debit_amount::numeric),  0)::text           AS "debitAmount",
       COALESCE(SUM(ve.credit_amount::numeric), 0)::text           AS "creditAmount",
       COALESCE(SUM(ve.transaction_debit_amount::numeric), 0)::text AS "transactionDebitAmount",
       COALESCE(SUM(ve.transaction_credit_amount::numeric), 0)::text AS "transactionCreditAmount",
       CASE WHEN COUNT(ve.base_debit_amount) = COUNT(ve.id)
         THEN COALESCE(SUM(ve.base_debit_amount::numeric), 0)::text END AS "baseDebitAmount",
       CASE WHEN COUNT(ve.base_credit_amount) = COUNT(ve.id)
         THEN COALESCE(SUM(ve.base_credit_amount::numeric), 0)::text END AS "baseCreditAmount",
       MAX(ve.transaction_currency)                                AS "transactionCurrency",
       MAX(ve.historical_exchange_rate)                            AS "historicalExchangeRate",
       MAX(ve.rate_convention)                                     AS "rateConvention",
       STRING_AGG(DISTINCT NULLIF(TRIM(ve.narration), ''), ' | ') AS narration,
       v.voucher_number                                            AS "voucherNumber",
       v.voucher_type                                              AS "voucherType",
       COALESCE(v.effective_date::date, v.voucher_date::date)      AS "voucherDate",
       v.description                                               AS "voucherDescription",
       v.created_at::text                                          AS "createdAt",
       v.currency,
       v.company_id AS "companyId"
     FROM voucher_entries ve
     JOIN vouchers v ON ve.voucher_id = v.id
     WHERE ${ledgerMatch}
       AND v.optional = false
       AND v.deleted_at IS NULL
       ${companyFilter}
       ${dateFilters}
     GROUP BY v.id, v.voucher_number, v.voucher_type, v.voucher_date, v.effective_date, v.description, v.created_at, v.currency, v.company_id
     ORDER BY COALESCE(v.effective_date::date, v.voucher_date::date), v.id`,
    params
  );

  return result.rows;
}

export async function getVoucherEntriesByBankAccount(
  bankAccountId: number,
  startDate?: string,
  endDate?: string,
  companyId?: number,
  options: { ownedOnly?: boolean } = {}
): Promise<AccountStatementEntryRow[]> {
  const params: StatementQueryParams = [bankAccountId];
  let dateFilters = "";
  let companyFilter = "";
  if (startDate) {
    params.push(startDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) >= $" + params.length + "::date";
  }
  if (endDate) {
    params.push(endDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) <= $" + params.length + "::date";
  }
  if (companyId) {
    params.push(companyId);
    companyFilter = " AND v.company_id = $" + params.length;
  }
  const result = await pool.query<AccountStatementEntryRow>(
    `SELECT
       ve.id                                                        AS "entryId",
       ve.voucher_id                                                AS "voucherId",
       ve.debit_amount                                              AS "debitAmount",
       ve.credit_amount                                             AS "creditAmount",
       ve.transaction_currency                                      AS "transactionCurrency",
       ve.transaction_debit_amount                                  AS "transactionDebitAmount",
       ve.transaction_credit_amount                                 AS "transactionCreditAmount",
       ve.base_debit_amount                                         AS "baseDebitAmount",
       ve.base_credit_amount                                        AS "baseCreditAmount",
       ve.historical_exchange_rate                                  AS "historicalExchangeRate",
       ve.rate_convention                                           AS "rateConvention",
       ve.narration,
       v.voucher_number                                             AS "voucherNumber",
       v.voucher_type                                               AS "voucherType",
       COALESCE(v.effective_date::date, v.voucher_date::date)       AS "voucherDate",
       v.description                                                AS "voucherDescription",
       v.currency,
       v.company_id                                                 AS "companyId"
     FROM voucher_entries ve
     JOIN vouchers v ON ve.voucher_id = v.id
     WHERE ve.bank_account_id = $1
       AND ${options.ownedOnly ? BANK_OWNED_LINE : "TRUE"}
       AND v.optional = false
       AND v.deleted_at IS NULL
       ${companyFilter}
       ${dateFilters}
     ORDER BY COALESCE(v.effective_date::date, v.voucher_date::date), v.id`,
    params
  );
  return result.rows;
}

export async function getVoucherEntriesByFixedAsset(
  fixedAssetId: number,
  startDate?: string,
  endDate?: string,
  companyId?: number,
  options: { ownedOnly?: boolean } = {}
): Promise<AccountStatementEntryRow[]> {
  const params: StatementQueryParams = [fixedAssetId];
  let dateFilters = "";
  let companyFilter = "";
  if (startDate) {
    params.push(startDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) >= $" + params.length + "::date";
  }
  if (endDate) {
    params.push(endDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) <= $" + params.length + "::date";
  }
  if (companyId) {
    params.push(companyId);
    companyFilter = " AND v.company_id = $" + params.length;
  }
  const result = await pool.query<AccountStatementEntryRow>(
    `SELECT
       ve.id                                                        AS "entryId",
       ve.voucher_id                                                AS "voucherId",
       ve.debit_amount                                              AS "debitAmount",
       ve.credit_amount                                             AS "creditAmount",
       ve.transaction_currency                                      AS "transactionCurrency",
       ve.transaction_debit_amount                                  AS "transactionDebitAmount",
       ve.transaction_credit_amount                                 AS "transactionCreditAmount",
       ve.base_debit_amount                                         AS "baseDebitAmount",
       ve.base_credit_amount                                        AS "baseCreditAmount",
       ve.historical_exchange_rate                                  AS "historicalExchangeRate",
       ve.rate_convention                                           AS "rateConvention",
       ve.narration,
       v.voucher_number                                             AS "voucherNumber",
       v.voucher_type                                               AS "voucherType",
       COALESCE(v.effective_date::date, v.voucher_date::date)       AS "voucherDate",
       v.description                                                AS "voucherDescription",
       v.currency,
       v.company_id                                                 AS "companyId"
     FROM voucher_entries ve
     JOIN vouchers v ON ve.voucher_id = v.id
     WHERE ve.fixed_asset_id = $1
       AND ${options.ownedOnly ? FIXED_ASSET_OWNED_LINE : "TRUE"}
       AND v.optional = false
       AND v.deleted_at IS NULL
       ${companyFilter}
       ${dateFilters}
     ORDER BY COALESCE(v.effective_date::date, v.voucher_date::date), v.id`,
    params
  );
  return result.rows;
}

export async function getVoucherEntriesBySupplier(
  supplierId: number,
  companyId?: number,
  startDate?: string,
  endDate?: string,
  options: { ownedOnly?: boolean } = {}
): Promise<AccountStatementEntryRow[]> {
  const params: StatementQueryParams = [supplierId];
  let dateFilters = "";
  let companyFilter = "";
  if (companyId) {
    params.push(companyId);
    companyFilter = " AND v.company_id = $" + params.length;
  }
  if (startDate) {
    params.push(startDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) >= $" + params.length + "::date";
  }
  if (endDate) {
    params.push(endDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) <= $" + params.length + "::date";
  }
  const result = await pool.query<AccountStatementEntryRow>(
    `SELECT
       ve.id                                                        AS "entryId",
       ve.voucher_id                                                AS "voucherId",
       ve.debit_amount                                              AS "debitAmount",
       ve.credit_amount                                             AS "creditAmount",
       ve.narration,
       ve.transaction_currency                                      AS "transactionCurrency",
       ve.transaction_debit_amount                                  AS "transactionDebitAmount",
       ve.transaction_credit_amount                                 AS "transactionCreditAmount",
       ve.base_debit_amount                                         AS "baseDebitAmount",
       ve.base_credit_amount                                        AS "baseCreditAmount",
       ve.historical_exchange_rate                                  AS "historicalExchangeRate",
       ve.rate_convention                                           AS "rateConvention",
       v.voucher_number                                             AS "voucherNumber",
       v.voucher_type                                               AS "voucherType",
       COALESCE(v.effective_date::date, v.voucher_date::date)       AS "voucherDate",
       v.description                                                AS "voucherDescription",
       v.created_at::text                                          AS "createdAt",
       v.company_id                                                 AS "companyId",
       v.currency
     FROM voucher_entries ve
     JOIN vouchers v ON ve.voucher_id = v.id
     WHERE ve.supplier_id = $1
       AND ${options.ownedOnly ? SUPPLIER_OWNED_LINE : "TRUE"}
       AND v.optional = false
       AND v.deleted_at IS NULL
       ${companyFilter}
       ${dateFilters}
     ORDER BY COALESCE(v.effective_date::date, v.voucher_date::date) DESC, v.id DESC`,
    params
  );
  return result.rows;
}

export async function getVoucherEntriesByEmployee(
  employeeId: number,
  companyId?: number,
  startDate?: string,
  endDate?: string,
  options: { ownedOnly?: boolean } = {}
): Promise<AccountStatementEntryRow[]> {
  const params: StatementQueryParams = [employeeId];
  let dateFilters = "";
  let companyFilter = "";
  if (companyId) {
    params.push(companyId);
    companyFilter = " AND v.company_id = $" + params.length;
  }
  if (startDate) {
    params.push(startDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) >= $" + params.length + "::date";
  }
  if (endDate) {
    params.push(endDate);
    dateFilters += " AND COALESCE(v.effective_date::date, v.voucher_date::date) <= $" + params.length + "::date";
  }
  const result = await pool.query<AccountStatementEntryRow>(
    `SELECT
       ve.id                                                        AS "entryId",
       ve.voucher_id                                                AS "voucherId",
       ve.debit_amount                                              AS "debitAmount",
       ve.credit_amount                                             AS "creditAmount",
       ve.transaction_currency                                      AS "transactionCurrency",
       ve.transaction_debit_amount                                  AS "transactionDebitAmount",
       ve.transaction_credit_amount                                 AS "transactionCreditAmount",
       ve.base_debit_amount                                         AS "baseDebitAmount",
       ve.base_credit_amount                                        AS "baseCreditAmount",
       ve.historical_exchange_rate                                  AS "historicalExchangeRate",
       ve.rate_convention                                           AS "rateConvention",
       ve.narration,
       v.voucher_number                                             AS "voucherNumber",
       v.voucher_type                                               AS "voucherType",
       COALESCE(v.effective_date::date, v.voucher_date::date)       AS "voucherDate",
       v.description                                                AS "voucherDescription",
       v.company_id                                                 AS "companyId",
       v.currency
     FROM voucher_entries ve
     JOIN vouchers v ON ve.voucher_id = v.id
     WHERE ve.employee_id = $1
       AND ${options.ownedOnly ? EMPLOYEE_OWNED_LINE : "TRUE"}
       AND v.optional = false
       AND v.deleted_at IS NULL
       ${companyFilter}
       ${dateFilters}
     ORDER BY COALESCE(v.effective_date::date, v.voucher_date::date) DESC, v.id DESC`,
    params
  );
  return result.rows;
}
