import { empty, isStatementBalanced, classifyAccount, isNonBalanceSheetRole } from "./statementClassification";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { sourceCashFlowTx } from "./professionalFinancialCashFlow";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { loadBalanceRows, type BalanceRow } from "../balances/ledgerBalanceEngine";
import { buildTrialBalance } from "../integrity/trialBalance";
import {
  dec,
  fmt,
  append,
  classification,
  cashAccount,
  type Classification,
  type MetaRow,
  type BankLinkRow,
  type StatementLine,
  type SinglePeriodFinancialStatements,
} from "./professionalFinancialStatementsHelpers";

const ZERO = new Decimal(0);

function signedSheet(row: BalanceRow) {
  return row.masterOpening.plus(row.carriedForward).plus(row.periodDebit).minus(row.periodCredit);
}

/**
 * The cash statement's source classification is deliberately conservative:
 * only vouchers with one actual non-cash counterpart and a nonzero cash delta
 * can enter a named section. Split receipts, bank transfers with extra lines,
 * mixed settlement vouchers and multi-line journals stay unclassified. This
 * prevents fabricated cash-flow classes or assertions of indirect CFO.
 *
 * A window aggregate across ALL qualifying vouchers prevents the 250-row
 * evidence sample cap from understating cash flow totals.
 */
export async function statementTx(
  tx: DbTransaction,
  input: { companyId: number; fromDate: string; asOfDate: string }
): Promise<SinglePeriodFinancialStatements> {
  const { companyId, fromDate, asOfDate } = input;
  const [sheetRows, pnlRows, trial, subtypeRows, linkedBanks, sourceCash] = await Promise.all([
    loadBalanceRows(tx, { companyId, from: fromDate, asOf: asOfDate }),
    loadBalanceRows(tx, { companyId, from: fromDate, asOf: asOfDate, excludeFiscalClose: true }),
    buildTrialBalance(companyId, asOfDate, tx),
    tx.execute(sql`SELECT id,code,sub_type FROM ledger_accounts WHERE company_id=${companyId}`),
    tx.execute(sql`SELECT linked_ledger_id FROM bank_accounts
    WHERE company_id=${companyId} AND linked_ledger_id IS NOT NULL
      AND deleted_at IS NULL`),
    sourceCashFlowTx(tx, companyId, fromDate, asOfDate),
  ]);
  const subtypes = new Map(resultRows<MetaRow>(subtypeRows).map((r) => [Number(r.id), r.sub_type]));
  const bankLinked = new Set(resultRows<BankLinkRow>(linkedBanks).map((r) => Number(r.linked_ledger_id)));
  const assets = empty(),
    liabilities = empty(),
    equity = empty(),
    unknown = empty();
  const revenue = empty(),
    otherIncome = empty(),
    costOfSales = empty(),
    operatingExpenses = empty();
  const financialLine = (row: BalanceRow, category: Classification): StatementLine => ({
    kind: row.kind,
    id: row.id,
    code: row.code,
    name: row.name,
    accountType: row.accountType,
    category,
    amountUsd: "0.00",
    openingSideAssumed: row.openingSideAssumed,
    currentSourceIsMutable: true,
  });
  let earnings = ZERO,
    openingTotalEquity = ZERO,
    cashOpening = ZERO,
    cashChange = ZERO;
  for (const row of sheetRows) {
    const closing = signedSheet(row);
    const brought = row.masterOpening.plus(row.carriedForward);
    const role = classification(row, subtypes);
    const classifyBalanceRole = () => {
      if (isNonBalanceSheetRole(role)) openingTotalEquity = openingTotalEquity.minus(brought);
      if (cashAccount(row, subtypes, bankLinked)) {
        cashOpening = cashOpening.plus(row.masterOpening).plus(row.carriedForward);
        cashChange = cashChange.plus(row.periodDebit).minus(row.periodCredit);
      }
    };
    classifyBalanceRole();
    if (closing.isZero()) continue;
    const item = financialLine(row, role);
    if (role === "income" || role === "expense" || role === "cost_of_sales") {
      earnings = earnings.minus(closing);
      continue;
    }
    if (role === "unknown" || role === "equity") {
      const appendUnclassified = () => {
        append(role === "unknown" ? unknown : equity, item, closing.negated());
      };
      appendUnclassified();
      continue;
    }
    // Classify advances by their actual debit or credit sign.
    if (role !== "asset" && role !== "liability") continue;
    if (closing.gt(0)) append(assets, item, closing);
    else append(liabilities, item, closing.negated());
  }
  const collectProfitRows = () => {
    for (const row of pnlRows) {
      if (row.kind !== "ledger") continue;
      const role = classification(row, subtypes);
      const movement = row.periodDebit.minus(row.periodCredit);
      if (movement.isZero()) continue;
      const item = financialLine(row, role);
      const applyIncome = () => {
        if (role === "income") {
          const other = classifyAccount(row, subtypes);
          append(other ? otherIncome : revenue, item, movement.negated());
        } else if (role === "cost_of_sales") append(costOfSales, item, movement);
        else if (role === "expense") append(operatingExpenses, item, movement);
      };
      applyIncome();
    }
  };
  collectProfitRows();
  const gross = dec(revenue.totalUsd).minus(costOfSales.totalUsd);
  const result = gross.plus(otherIncome.totalUsd).minus(operatingExpenses.totalUsd);
  const adjEquity = dec(equity.totalUsd).plus(earnings);
  const otherEquityMovements = adjEquity.minus(openingTotalEquity).minus(result);
  const equityBridgeDifference = openingTotalEquity.plus(result).plus(otherEquityMovements).minus(adjEquity);
  const reportedDifference = dec(assets.totalUsd).minus(liabilities.totalUsd).minus(adjEquity);
  // Unclassified credit-positive amounts explain part of the reported balance
  // sheet difference, but must never make an incomplete statement look balanced.
  const mismatch = reportedDifference.minus(unknown.totalUsd);
  const classifiedSum = sourceCash.operating
    .plus(sourceCash.investing)
    .plus(sourceCash.financing)
    .plus(sourceCash.unclassified);
  const controlDifference = cashChange.minus(classifiedSum);
  const blockers: string[] = [];
  const warnings: string[] = [
    "Report uses current master opening balances and classifications with historical effective-date postings; it is not an immutable past system-state snapshot.",
    "Cash-flow labels only cover single-counterparty vouchers. All other cash movements remain explicitly unclassified instead of inferred.",
    "Income and expense subtotals use source ledger codes/types; missing source attribution and unposted operating inventory/charges are not generated into GL.",
    "For closed fiscal years, balance-sheet earnings include posted closing movements; period P&L excludes fiscal-close journals.",
  ];
  const unknownAbs = unknown.lines.reduce((n, r) => n.plus(dec(r.amountUsd).abs()), ZERO);
  function collectBalanceWarnings() {
    if (!trial.balanced || mismatch.abs().gt("0.01"))
      blockers.push(`Trial balance/balance sheet discrepancy: USD ${fmt(mismatch)}; no balancing entry generated.`);
    if (unknown.lines.length)
      blockers.push(
        `${unknown.lines.length} unclassified financial position line(s): USD ${fmt(unknownAbs)} absolute.`
      );
    if (controlDifference.abs().gt("0.01"))
      blockers.push(
        `Cash flow source line delta does not agree with canonical cash account activity: USD ${fmt(controlDifference)}.`
      );
    if (sourceCash.unclassified.abs().gt("0.01"))
      blockers.push("Some cash movements have no verified operating/investing/financing classification.");
    if (trial.openingSidesAssumed > 0)
      warnings.push(`${trial.openingSidesAssumed} account opening(s) rely on the default Dr/Cr side.`);
    if (sourceCash.truncated)
      warnings.push(
        "The cash-flow source voucher sample is capped at 250, but aggregate cash-flow totals cover all qualifying journals."
      );
  }

  collectBalanceWarnings();
  return {
    companyId,
    fromDate,
    asOfDate,
    currency: "USD",
    basis: "POSTED_HISTORICAL_BASE",
    financialPosition: {
      assets,
      liabilities,
      equity,
      unclassified: unknown,
      unclosedEarningsUsd: fmt(earnings),
      totalEquityIncludingEarningsUsd: fmt(adjEquity),
      reportedBalanceSheetDifferenceUsd: fmt(reportedDifference),
      assetsMinusLiabilitiesAndEquityUsd: fmt(mismatch),
      balanced: isStatementBalanced(trial, mismatch, unknown),
    },
    profitAndLoss: {
      revenue,
      otherIncome,
      costOfSales,
      operatingExpenses,
      grossProfitUsd: fmt(gross),
      operatingResultUsd: fmt(result),
      periodNetResultUsd: fmt(result),
      priorPeriodClosingJournalsExcluded: true,
    },
    changesInEquity: {
      openingTotalEquityUsd: fmt(openingTotalEquity),
      periodResultUsd: fmt(result),
      otherBookedEquityMovementsUsd: fmt(otherEquityMovements),
      closingTotalEquityUsd: fmt(adjEquity),
      differenceUsd: fmt(equityBridgeDifference),
      otherMovementsRequireReview: true,
    },
    cashFlow: {
      operatingUsd: fmt(sourceCash.operating),
      investingUsd: fmt(sourceCash.investing),
      financingUsd: fmt(sourceCash.financing),
      unclassifiedUsd: fmt(sourceCash.unclassified),
      recognizedCashMovementUsd: fmt(classifiedSum),
      actualCashMovementUsd: fmt(cashChange),
      cashFlowClassificationDifferenceUsd: fmt(controlDifference),
      openingCashUsd: fmt(cashOpening),
      closingCashUsd: fmt(cashOpening.plus(cashChange)),
      sourceVoucherCount: sourceCash.count,
      sampleTruncated: sourceCash.truncated,
      sourceSample: sourceCash.sample,
      basis: "POSTED_SIMPLE_COUNTERPARTY_JOURNALS",
      certified: false,
    },
    controls: {
      trialBalanceDifferenceUsd: trial.unexplainedDifference,
      trialBalanceBalanced: trial.balanced,
      assumedOpeningSides: trial.openingSidesAssumed,
      unknownAccounts: unknown.lines.length,
      unknownAbsAmountUsd: fmt(unknownAbs),
      recognizedCashAndSourceAgree: controlDifference.abs().lte("0.01"),
      historicalMasterValuesUnversioned: true,
      certified: false,
      blockers,
      warnings,
    },
  };
}
