import Decimal from "decimal.js";
import type { BalanceRow } from "../balances/ledgerBalanceEngine";
import {
  append,
  cashAccount,
  type Classification,
  classification,
  type StatementLine,
} from "./professionalFinancialStatementsHelpers";
import { classifyAccount, empty, isNonBalanceSheetRole } from "./statementClassification";

const ZERO = new Decimal(0);
type Subtypes = Map<number, string | null>;

function signedSheet(row: BalanceRow) {
  return row.masterOpening.plus(row.carriedForward).plus(row.periodDebit).minus(row.periodCredit);
}

function financialLine(row: BalanceRow, category: Classification): StatementLine {
  return {
    kind: row.kind,
    id: row.id,
    code: row.code,
    name: row.name,
    accountType: row.accountType,
    category,
    amountUsd: "0.00",
    openingSideAssumed: row.openingSideAssumed,
    currentSourceIsMutable: true,
  };
}

/** Equity and cash as they were brought into the period, and how much cash moved in it. */
export function periodOpenings(sheetRows: BalanceRow[], subtypes: Subtypes, bankLinked: Set<number>) {
  let openingTotalEquity = ZERO;
  let cashOpening = ZERO;
  let cashChange = ZERO;
  for (const row of sheetRows) {
    const brought = row.masterOpening.plus(row.carriedForward);
    if (isNonBalanceSheetRole(classification(row, subtypes))) openingTotalEquity = openingTotalEquity.minus(brought);
    if (cashAccount(row, subtypes, bankLinked)) {
      cashOpening = cashOpening.plus(row.masterOpening).plus(row.carriedForward);
      cashChange = cashChange.plus(row.periodDebit).minus(row.periodCredit);
    }
  }
  return { openingTotalEquity, cashOpening, cashChange };
}

function isUnclosedResult(role: Classification) {
  return role === "income" || role === "expense" || role === "cost_of_sales";
}

/** The sections of the financial position, with the income and cost balances not yet closed as earnings. */
export function classifySheetRows(sheetRows: BalanceRow[], subtypes: Subtypes) {
  const assets = empty();
  const liabilities = empty();
  const equity = empty();
  const unknown = empty();
  let earnings = ZERO;
  for (const row of sheetRows) {
    const closing = signedSheet(row);
    if (closing.isZero()) continue;
    const role = classification(row, subtypes);
    if (isUnclosedResult(role)) {
      earnings = earnings.minus(closing);
      continue;
    }
    const item = financialLine(row, role);
    // Classify advances by their actual debit or credit sign.
    if (role === "asset" || role === "liability") {
      if (closing.gt(0)) append(assets, item, closing);
      else append(liabilities, item, closing.negated());
    } else append(role === "unknown" ? unknown : equity, item, closing.negated());
  }
  return { assets, liabilities, equity, unknown, earnings };
}

/** The ledger movements of the period by profit and loss section. */
export function classifyProfitRows(pnlRows: BalanceRow[], subtypes: Subtypes) {
  const revenue = empty();
  const otherIncome = empty();
  const costOfSales = empty();
  const operatingExpenses = empty();
  for (const row of pnlRows.filter((candidate) => candidate.kind === "ledger")) {
    const role = classification(row, subtypes);
    const movement = row.periodDebit.minus(row.periodCredit);
    if (movement.isZero()) continue;
    const item = financialLine(row, role);
    if (role === "income") append(classifyAccount(row, subtypes) ? otherIncome : revenue, item, movement.negated());
    else if (role === "cost_of_sales") append(costOfSales, item, movement);
    else if (role === "expense") append(operatingExpenses, item, movement);
  }
  return { revenue, otherIncome, costOfSales, operatingExpenses };
}
