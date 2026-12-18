import { statementTx } from "./financialStatementPeriod";

/**
 * Unified Accounting Phase 11: single-company financial statement workpaper.
 * READ ONLY. One canonical ledger, no posting/backdating/revaluing history.
 * Financial statements are provisional until the user's accounting team
 * certifies opening balances, cash flow classification and historical FX.
 */

import { sql } from "drizzle-orm";

import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { companyBusinessDate } from "../companyBusinessDate";
import { fxDay } from "../monetary-fx/monetaryFxRates";

import {
  priorClosingPeriod,
  type StatementLine,
  type SinglePeriodFinancialStatements,
  type ProfessionalFinancialPackage,
} from "./professionalFinancialStatementsHelpers";
export type {
  StatementLine,
  StatementSection,
  SinglePeriodFinancialStatements,
  ProfessionalFinancialPackage,
} from "./professionalFinancialStatementsHelpers";

export async function professionalFinancialStatementsTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    asOfDate: string;
    fromDate: string;
    compare: boolean;
  }
): Promise<ProfessionalFinancialPackage> {
  const { companyId } = input;
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new Error("FINANCIAL_COMPANY_INVALID");
  await assertTransactionCompanyScope(tx, companyId);
  const asOfDate = fxDay(input.asOfDate),
    fromDate = fxDay(input.fromDate);
  if (fromDate > asOfDate) throw new Error("FINANCIAL_PERIOD_INVALID");
  const now = await companyBusinessDate(companyId, tx);
  if (asOfDate > now) throw new Error("FINANCIAL_FUTURE_DATE_INVALID");
  const base = await tx.execute(sql`SELECT COALESCE(base_currency,'USD') AS base_currency
  FROM companies WHERE id=${companyId}`);
  const company = resultRows<{ base_currency: string } & Record<string, unknown>>(base)[0];
  if (!company || String(company.base_currency).toUpperCase() !== "USD")
    throw new Error("FINANCIAL_BASE_CURRENCY_UNSUPPORTED");
  const current = await statementTx(tx, { companyId, fromDate, asOfDate });
  const comparePeriod = input.compare ? priorClosingPeriod(fromDate, asOfDate) : null;
  const comparison = comparePeriod
    ? await statementTx(tx, {
        companyId,
        fromDate: comparePeriod.fromDate,
        asOfDate: comparePeriod.asOfDate,
      })
    : null;
  return {
    companyId,
    fromDate,
    asOfDate,
    currency: "USD",
    current,
    comparison,
    comparisonPeriod: comparePeriod,
    reportStatus: "PROVISIONAL_NOT_CERTIFIED",
    disclosure: {
      postedOnly:
        "All statements use company-owned, live, nonoptional, posted voucher entries and their original historical USD base, plus existing opening balances. No expected invoices or stock profit values are fabricated.",
      fiscalClose:
        "Balance sheet includes fiscal closing journals in retained earnings; period P&L excludes them via canonical excludeFiscalClose rule.",
      cashFlow:
        "Direct cash classification is provisional and requires voucher source review, particularly split payments, capital expenditure, dividends, loan servicing, FX translation and internal cash transfers. Unclassified is included in cash movement, never silently discarded.",
      currency:
        "USD booked historic base only. No present-day FX revaluation of historical invoice, cost, expense or sales amounts.",
      factoryStock:
        "Factory raw, work in progress and finished goods must be included only via posted GL and not current operational Factory valuation added a second time.",
      intercompany:
        "Company standalone statement only. Internal revenue, loans, shared costs, unrealized group stock profit and investment/equity eliminations must be reviewed in the Phase 9 provisional consolidation workpaper.",
      historical:
        "Historical as-of data is a retrospective view of currently surviving ledger records, not an immutable system-time proof of what existed on the selected date. Missing legacy FX and mutable openings are unverified.",
    },
  };
}
