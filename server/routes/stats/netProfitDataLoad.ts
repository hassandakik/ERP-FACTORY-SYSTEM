import type { Company } from "@shared/schema";
import { readLedgerClassificationNames } from "../../services/accounting/ledgerRoleIdentity";
import { db, pool } from "../../db";
import { storage } from "../../storage";
import { toMoney } from "../../lib/money";
import { notFiscalClosingVoucherText } from "../../services/accounting/balances/periodReportRules";
import { getNetProfitFuturePnlPolicy } from "./netProfitFuturePnlPolicy";

/** One ledger account row as mapped to camelCase below: the original columns
 *  guaranteed to exist in every deployment (including pre-migration prod).
 *  Satisfies the shared `AccountLike` the net-position classifiers accept. */
export type NetProfitLedgerAccount = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  classificationName?: string;
  accountType: string;
  subType: string | null;
  openingBalance: string;
  openingBalanceSide: string;
  active: boolean;
  isHidden: boolean;
  parentId: number | null;
  deletedAt: string | null;
  createdAt: string;
  category: string | null;
};

export interface NetProfitData {
  companyRecord: Company | undefined;
  companyAccounts: NetProfitLedgerAccount[];
  companyBaseCurrency: string;
  accountBalances: Map<number, { debit: number; credit: number }>;
  /**
   * The same balances without the fiscal closing journals (wave 17 A): the
   * P&L pass reads these, so a closed year's profit is still reported; the
   * balance-sheet side (and retained earnings) reads `accountBalances`.
   */
  profitAndLossBalances: Map<number, { debit: number; credit: number }>;
}

/** The full balance per account, and the balance for profit and loss without year-end closing and future entries. */
function balancesByAccount(groupedLedgerRows: {
  rows:
    | {
        ledger_account_id: string;
        total_debit: string;
        total_credit: string;
        close_debit: string;
        close_credit: string;
        future_pnl_debit: string;
        future_pnl_credit: string;
      }[]
    | {
        ledger_account_id: string;
        total_debit: string;
        total_credit: string;
        close_debit: string;
        close_credit: string;
        future_pnl_debit: string;
        future_pnl_credit: string;
      }[];
}) {
  // Build accountBalances from grouped SQL result.
  // Account-company scoped: migrated accounts carry their full balance to the
  // destination company regardless of which company their vouchers belong to.
  const accountBalances = new Map<number, { debit: number; credit: number }>();
  const profitAndLossBalances = new Map<number, { debit: number; credit: number }>();
  for (const row of groupedLedgerRows.rows) {
    if (row.ledger_account_id) {
      accountBalances.set(Number(row.ledger_account_id), {
        debit: toMoney(row.total_debit).toNumber(),
        credit: toMoney(row.total_credit).toNumber(),
      });
      profitAndLossBalances.set(Number(row.ledger_account_id), {
        debit: toMoney(row.total_debit).minus(toMoney(row.close_debit)).minus(toMoney(row.future_pnl_debit)).toNumber(),
        credit: toMoney(row.total_credit)
          .minus(toMoney(row.close_credit))
          .minus(toMoney(row.future_pnl_credit))
          .toNumber(),
      });
    }
  }
  return { accountBalances, profitAndLossBalances };
}

/**
 * Load everything /api/stats/net-profit computes from: the company row, its
 * ledger accounts, and the grouped ledger-account balances.
 *
 * tests/snapshots/report-characterization.json pins the endpoint's output across the move.
 */
export async function loadNetProfitData(
  companyId: number,
  toDate: string | null | undefined,
  liveBusinessDate?: string | null
): Promise<NetProfitData> {
  // Program 6D optimization: replace the large per-row entry materialisations
  // with grouped-SQL queries. Wave 10: customers, suppliers and employees come
  // from the one balance engine (services/accounting/balances/netPositionParties.ts),
  // so only the ledger-account aggregate is loaded here; vouchers count from
  // COALESCE(effective_date, voucher_date). The grouped form was validated by the
  // Program 6D reconciliation script (995/995 cases, max diff < 1e-9) and by
  // query-plan evidence showing 97-99% reduction in rows returned to the app.
  //
  //   groupedLedgerRows — SUM per ledger_account_id of the company's own
  //   vouchers on its own accounts (engine rule 4, wave 17 A). Before, lines
  //   were read by the ACCOUNT's company, so another company's vouchers posted
  //   on this company's accounts counted here but not on its balance sheet;
  //   such lines are the engine's missingAccount bucket of the posting company.
  //
  // pool.query is used (not db.select) to avoid the Drizzle ::cast-in-sql-template
  // issue documented in the project memory.
  const futurePnlPolicy = getNetProfitFuturePnlPolicy(companyId, toDate, liveBusinessDate);
  const _entryParams = futurePnlPolicy.params;
  const _dateClause = futurePnlPolicy.ledgerDateFilter;
  const _futurePnlFilter = futurePnlPolicy.futurePnlFilter;

  const [companyRecord, companyAccounts, groupedLedgerRows] = await Promise.all([
    storage.getCompanyById(companyId),
    // Use a raw pool query so we only SELECT the original columns that are
    // guaranteed to exist in every deployment (including pre-migration prod).
    // Drizzle's db.select().from(ledgerAccounts) generates explicit column
    // names from the schema, which includes the new multi-currency columns —
    // those cause a "column does not exist" error on old production schemas.
    pool
      .query<{
        id: number;
        company_id: number;
        code: string;
        name: string;
        account_type: string;
        sub_type: string | null;
        opening_balance: string;
        opening_balance_side: string;
        active: boolean;
        is_hidden: boolean;
        parent_id: number | null;
        deleted_at: string | null;
        created_at: string;
        category: string | null;
      }>(
        `SELECT id, company_id, code, name, account_type, sub_type,
            opening_balance, opening_balance_side, active, is_hidden,
            parent_id, deleted_at, created_at, category
     FROM ledger_accounts
     WHERE company_id = $1 AND deleted_at IS NULL
     ORDER BY code ASC`,
        [companyId]
      )
      .catch(() =>
        // Fallback for schemas where the category column hasn't been added yet
        pool.query<{
          id: number;
          company_id: number;
          code: string;
          name: string;
          account_type: string;
          sub_type: string | null;
          opening_balance: string;
          opening_balance_side: string;
          active: boolean;
          is_hidden: boolean;
          parent_id: number | null;
          deleted_at: string | null;
          created_at: string;
          category: string | null;
        }>(
          `SELECT id, company_id, code, name, account_type, sub_type,
              opening_balance, opening_balance_side, active, is_hidden,
              parent_id, deleted_at, created_at, NULL::text AS category
       FROM ledger_accounts
       WHERE company_id = $1 AND deleted_at IS NULL
       ORDER BY code ASC`,
          [companyId]
        )
      )
      .then((r) =>
        r.rows.map((row) => ({
          id: row.id,
          companyId: row.company_id,
          code: row.code,
          name: row.name,
          accountType: row.account_type,
          subType: row.sub_type,
          openingBalance: row.opening_balance ?? "0",
          // A sideless opening keeps no side here, so getAccountNetBalance takes
          // the engine's default side for the account type (wave 17 A); it was
          // forced to Dr.
          openingBalanceSide: row.opening_balance_side ?? "",
          active: row.active,
          isHidden: row.is_hidden,
          parentId: row.parent_id,
          deletedAt: row.deleted_at,
          createdAt: row.created_at,
          category: row.category,
        }))
      ),
    // 1. Ledger-account balances — account-company scoped (migrated-account rule)
    // COALESCE(base_debit_amount, debit_amount): uses historical USD base when available
    // (i.e. after backfill), falls back to debit_amount for legacy rows.
    // Falls back to plain debit_amount/credit_amount when base columns are absent.
    pool
      .query<{
        ledger_account_id: string;
        total_debit: string;
        total_credit: string;
        close_debit: string;
        close_credit: string;
        future_pnl_debit: string;
        future_pnl_credit: string;
      }>(
        `SELECT ve.ledger_account_id,
            SUM(COALESCE(ve.base_debit_amount,  ve.debit_amount)::numeric)  AS total_debit,
            SUM(COALESCE(ve.base_credit_amount, ve.credit_amount)::numeric) AS total_credit,
            COALESCE(SUM(COALESCE(ve.base_debit_amount,  ve.debit_amount)::numeric)
              FILTER (WHERE NOT (${notFiscalClosingVoucherText("v")})), 0) AS close_debit,
            COALESCE(SUM(COALESCE(ve.base_credit_amount, ve.credit_amount)::numeric)
              FILTER (WHERE NOT (${notFiscalClosingVoucherText("v")})), 0) AS close_credit,
            COALESCE(SUM(COALESCE(ve.base_debit_amount, ve.debit_amount)::numeric)
              FILTER (WHERE (${notFiscalClosingVoucherText("v")}) ${_futurePnlFilter}), 0) AS future_pnl_debit,
            COALESCE(SUM(COALESCE(ve.base_credit_amount, ve.credit_amount)::numeric)
              FILTER (WHERE (${notFiscalClosingVoucherText("v")}) ${_futurePnlFilter}), 0) AS future_pnl_credit
     FROM voucher_entries ve
     JOIN vouchers        v  ON ve.voucher_id        = v.id
     JOIN ledger_accounts la ON ve.ledger_account_id = la.id
     WHERE la.company_id = $1
       AND v.company_id  = $1
       AND v.optional    = false
       AND v.deleted_at IS NULL
       ${_dateClause}
     GROUP BY ve.ledger_account_id`,
        _entryParams
      )
      .catch(() =>
        pool.query<{
          ledger_account_id: string;
          total_debit: string;
          total_credit: string;
          close_debit: string;
          close_credit: string;
          future_pnl_debit: string;
          future_pnl_credit: string;
        }>(
          `SELECT ve.ledger_account_id,
              SUM(ve.debit_amount::numeric)  AS total_debit,
              SUM(ve.credit_amount::numeric) AS total_credit,
              COALESCE(SUM(ve.debit_amount::numeric)
                FILTER (WHERE NOT (${notFiscalClosingVoucherText("v")})), 0) AS close_debit,
              COALESCE(SUM(ve.credit_amount::numeric)
                FILTER (WHERE NOT (${notFiscalClosingVoucherText("v")})), 0) AS close_credit,
              COALESCE(SUM(ve.debit_amount::numeric)
                FILTER (WHERE (${notFiscalClosingVoucherText("v")}) ${_futurePnlFilter}), 0) AS future_pnl_debit,
              COALESCE(SUM(ve.credit_amount::numeric)
                FILTER (WHERE (${notFiscalClosingVoucherText("v")}) ${_futurePnlFilter}), 0) AS future_pnl_credit
       FROM voucher_entries ve
       JOIN vouchers        v  ON ve.voucher_id        = v.id
       JOIN ledger_accounts la ON ve.ledger_account_id = la.id
       WHERE la.company_id = $1
         AND v.company_id  = $1
         AND v.optional    = false
         AND v.deleted_at IS NULL
         ${_dateClause}
       GROUP BY ve.ledger_account_id`,
          _entryParams
        )
      ),
  ]);
  const roleNames = await readLedgerClassificationNames(db, companyId);
  const companyBaseCurrency = companyRecord?.baseCurrency || "USD";

  const { accountBalances, profitAndLossBalances } = balancesByAccount(groupedLedgerRows);

  return {
    companyRecord,
    companyAccounts: companyAccounts.map((account) =>
      roleNames.has(account.id) ? { ...account, classificationName: roleNames.get(account.id) } : account
    ),
    companyBaseCurrency,
    accountBalances,
    profitAndLossBalances,
  };
}
