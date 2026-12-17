import type { TrialBalanceReport } from "../integrity/trialBalance";
import Decimal from "decimal.js";
import { type BalanceRow } from "../balances/ledgerBalanceEngine";
import { isIndirectIncome } from "../account/accountClassification";
import { type Classification, type StatementSection } from "./professionalFinancialStatementsHelpers";

export function empty(): StatementSection {
  return { lines: [], totalUsd: "0.00" };
}

export function isStatementBalanced(trial: TrialBalanceReport, mismatch: Decimal, unknown: StatementSection) {
  return trial.balanced && mismatch.abs().lte("0.01") && unknown.lines.length === 0;
}

export function classifyAccount(row: BalanceRow, subtypes: Map<number, string | null>) {
  const code = String(row.code ?? "").toUpperCase();
  const other =
    isIndirectIncome(row.accountType, row.id === null ? null : subtypes.get(row.id)) ||
    code === "OTHER_INCOME" ||
    code.startsWith("OTHER_INCOME-") ||
    code === "FX-REALIZED" ||
    code.startsWith("FX-REALIZED-");
  return other;
}

export function isNonBalanceSheetRole(role: Classification) {
  return role === "equity" || role === "income" || role === "expense" || role === "cost_of_sales";
}
