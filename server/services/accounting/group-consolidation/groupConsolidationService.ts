/**
 * Phase 9: intercompany reconciliation and provisional financial consolidation.
 *
 * Read-only and base USD only. Reuses the canonical per-company balance
 * engine, owner-recorded intercompany links, and the group pair matcher.
 * Elimination adjustments exist only in this report, NEVER in vouchers.
 *
 * Financial statements remain PROVISIONAL until every company is certified,
 * period locks, internal sales/expenses and investment/equity eliminations
 * have been reviewed. Do not conflate this GL report with Group Net Position.
 */
import { moneyString } from "../../../lib/money";
import {
  loadConsolidationMemberBalances,
  decimal,
  type ConsolidatedRow,
  type ConsolidatedCompany,
  type ConsolidationMemberScope,
} from "./loadConsolidationMemberBalances";
export type { FinancialClass, ConsolidatedRow, ConsolidatedCompany } from "./loadConsolidationMemberBalances";
import {
  buildConsolidationEliminations,
  absolute,
  type ConsolidationElimination,
  type ConsolidationPair,
} from "./buildConsolidationEliminations";
export type { ConsolidationElimination, ConsolidationPair } from "./buildConsolidationEliminations";

export interface ConsolidationReport {
  asOfDate: string;
  fromDate: string;
  currency: "USD";
  mode: "PROVISIONAL_LEDGER_CONSOLIDATION";
  companies: ConsolidatedCompany[];
  rows: ConsolidatedRow[];
  pairs: ConsolidationPair[];
  eliminations: ConsolidationElimination[];
  totals: {
    grossDebitUsd: string;
    grossCreditUsd: string;
    grossUnbalancedUsd: string;
    eliminationDebitUsd: string;
    eliminationCreditUsd: string;
    adjustedDebitUsd: string;
    adjustedCreditUsd: string;
    adjustedUnbalancedUsd: string;
    assetsUsd: string;
    liabilitiesUsd: string;
    equityUsd: string;
    periodIncomeUsd: string;
    periodCostOfSalesUsd: string;
    periodOperatingExpensesUsd: string;
    periodResultBeforeInternalSalesEliminationUsd: string;
    unmatchedIntercompanyUsd: string;
  };
  certification: {
    historicalFxResolved: boolean;
    unknownBalanceRows: number;
    unknownAmountUsd: string;
    unpairedOrMismatchedPairs: number;
    blockedEliminationPairs: number;
    bookBalanced: boolean;
    certified: false;
    blockers: string[];
  };
  policy: {
    balanceBasis: string;
    eliminationBasis: string;
    unmatched: string;
    internalSales: string;
    fx: string;
    ownership: string;
    netPosition: string;
    period: string;
    status: string;
  };
}
function statementTotals(rows: ConsolidatedRow[]) {
  const sums = emptyStatementTotals();
  for (const item of rows) {
    accumulateStatementRow(sums, item);
  }
  return sums;
}
function splitDebits(rows: ConsolidatedRow[], adjusted: boolean) {
  return rows.reduce(
    (acc, r) => {
      const v = decimal(adjusted ? r.adjustedUsd : r.bookedUsd);
      if (v.gt(0)) acc.debit = acc.debit.plus(v);
      else acc.credit = acc.credit.plus(v.negated());
      return acc;
    },
    { debit: decimal(0), credit: decimal(0) }
  );
}
export async function consolidatedAccountingReport(input: {
  asOfDate: string;
  fromDate: string;
  selectedCompanyIds: readonly number[];
  allowedCompanyIds: ReadonlySet<number>;
  withMemberScope?: ConsolidationMemberScope;
}): Promise<ConsolidationReport> {
  const consolidationMemberBalances = await loadConsolidationMemberBalances(input);
  const { asOfDate, fromDate, rows, origins, balanceByKey, paired } = consolidationMemberBalances;
  const consolidationEliminations = buildConsolidationEliminations({ paired, balanceByKey, rows });
  const { pairs, blocked, retained } = consolidationEliminations;
  const gross = splitDebits(rows, false),
    net = splitDebits(rows, true);
  const summary = statementTotals(rows);
  const unmatched = paired.pairs.reduce((n, p) => n.plus(absolute(decimal(p.difference))), decimal(0));
  const unknownRows = rows.filter((r) => r.financialClass === "unknown" && decimal(r.bookedUsd).abs().gt("0.005"));
  const unresolved = unknownRows.reduce((n, r) => n.plus(absolute(decimal(r.bookedUsd))), decimal(0));
  const fxReady = origins.every((c) => c.historicalFxReady);
  const problems: string[] = [];
  if (!fxReady) problems.push("Unresolved historical currency columns or openings in one or more companies");
  if (unknownRows.length) problems.push("Unattributed/unknown-class trial-balance lines remain");
  if (blocked) problems.push("Some intercompany matches cannot be safely attributed to their GL account sides");
  if (pairs.some((p) => p.status !== "matched"))
    problems.push("Unpaired or mismatched intercompany balances remain visible");
  if (absolute(gross.debit.minus(gross.credit)).gt("0.01"))
    problems.push("Gross trial balance does not reconcile to zero");
  problems.push(
    "Intercompany sales, COGS, income/expense, investment-in-subsidiary and equity eliminations require source-document mapping; NOT automatically posted or assumed"
  );
  problems.push("Financial statements remain provisional; as-of historical openings may have been subsequently edited");
  return {
    asOfDate,
    fromDate,
    currency: "USD",
    mode: "PROVISIONAL_LEDGER_CONSOLIDATION" as const,
    companies: origins,
    rows,
    pairs,
    eliminations: retained,
    totals: {
      grossDebitUsd: moneyString(gross.debit),
      grossCreditUsd: moneyString(gross.credit),
      grossUnbalancedUsd: moneyString(gross.debit.minus(gross.credit)),
      eliminationDebitUsd: moneyString(retained.reduce((n, e) => n.plus(e.amountUsd), decimal(0))),
      eliminationCreditUsd: moneyString(retained.reduce((n, e) => n.plus(e.amountUsd), decimal(0))),
      adjustedDebitUsd: moneyString(net.debit),
      adjustedCreditUsd: moneyString(net.credit),
      adjustedUnbalancedUsd: moneyString(net.debit.minus(net.credit)),
      assetsUsd: moneyString(summary.assets),
      liabilitiesUsd: moneyString(summary.liabilities),
      equityUsd: moneyString(summary.equity),
      periodIncomeUsd: moneyString(summary.income),
      periodCostOfSalesUsd: moneyString(summary.costOfSales),
      periodOperatingExpensesUsd: moneyString(summary.expenses),
      periodResultBeforeInternalSalesEliminationUsd: moneyString(
        summary.income.minus(summary.costOfSales).minus(summary.expenses)
      ),
      unmatchedIntercompanyUsd: moneyString(unmatched),
    },
    certification: {
      historicalFxResolved: fxReady,
      unknownBalanceRows: unknownRows.length,
      unknownAmountUsd: moneyString(unresolved),
      unpairedOrMismatchedPairs: pairs.filter((p) => p.status !== "matched").length,
      blockedEliminationPairs: blocked,
      bookBalanced: absolute(gross.debit.minus(gross.credit)).lte("0.01"),
      certified: false as const,
      blockers: problems,
    },
    policy: {
      balanceBasis:
        "One canonical company-scoped trial-balance read per selected company; historical booked USD debit positive, including master openings.",
      eliminationBasis:
        "Only verified two-company same-pair intercompany receivable/payable opposite balances are offset through read-only matched debit/credit presentation entries. No posted vouchers.",
      unmatched:
        "Every residual and unpaired external or ambiguous relationship remains visible; unsupported matching is excluded rather than forced to zero.",
      internalSales:
        "Income, internal sales/profits, intercompany COGS, stock profit and fixed-asset/ownership eliminations are not certified by balance-pair matching.",
      fx: "Company functional/base currency must be USD; historical FX readiness is reported. No revaluation or foreign-currency restatement is written.",
      ownership:
        "Selected active authorized companies only, independently scoped with each company RLS, no accidental group company inclusion.",
      netPosition:
        "Not the existing Group Net Position. That management report has different company/type exclusions and presentation FX rules; no second elimination is applied to it.",
      period:
        "P&L totals use posted period activity from fromDate to asOfDate. Balance sheet and trial balance use booked USD balances through asOfDate.",
      status:
        "Informational consolidation workpaper, NOT a legally certified consolidated set of financial statements.",
    },
  };
}

function emptyStatementTotals() {
  return {
    assets: decimal(0),
    liabilities: decimal(0),
    equity: decimal(0),
    income: decimal(0),
    costOfSales: decimal(0),
    expenses: decimal(0),
    unknown: decimal(0),
  };
}

function accumulateStatementRow(sums: ReturnType<typeof emptyStatementTotals>, item: ConsolidatedRow) {
  const closing = decimal(item.adjustedUsd);
  switch (item.financialClass) {
    case "asset":
      if (closing.gte(0)) sums.assets = sums.assets.plus(closing);
      else sums.liabilities = sums.liabilities.plus(closing.negated());
      break;
    case "liability":
      if (closing.lte(0)) sums.liabilities = sums.liabilities.plus(closing.negated());
      else sums.assets = sums.assets.plus(closing);
      break;
    case "equity":
      sums.equity = sums.equity.minus(closing);
      break;
    case "income":
      sums.income = sums.income.minus(item.periodMovementUsd);
      break;
    case "cost_of_sales":
      sums.costOfSales = sums.costOfSales.plus(item.periodMovementUsd);
      break;
    case "expense":
      sums.expenses = sums.expenses.plus(item.periodMovementUsd);
      break;
    case "unknown":
      sums.unknown = sums.unknown.plus(closing);
      break;
  }
}
