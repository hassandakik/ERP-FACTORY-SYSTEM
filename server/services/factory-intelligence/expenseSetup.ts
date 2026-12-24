/** Which ledger accounts could be the factory's running costs. A suggestion only: nothing counts until a person saves it. */
import { sql } from "drizzle-orm";
import { addDays } from "@shared/factoryIntelligence/calendar";
import type { ExpenseKind, ExpenseRule, IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { loadBalanceRows } from "../accounting/balances/ledgerBalanceEngine";
import { out } from "./decimal";
import { loadFactoryClock } from "./reportContext";

export function expensesConfigured({ expenses }: Pick<IntelligenceConfig, "expenses">): boolean {
  return expenses.rules.length > 0 || Object.values(expenses.assumptions).some((amount) => amount !== null);
}

export interface ExpenseSuggestion {
  accountId: number;
  name: string;
  /** Average of the last 90 days per month, in USD. */
  monthly: number;
  kind: ExpenseKind;
  behaviour: ExpenseRule["behaviour"];
  choice: "suggested" | "check" | "excluded";
  reason: string;
}

type Verdict = Pick<ExpenseSuggestion, "kind" | "choice" | "reason">;

/** The first rule that matches wins: what is already counted elsewhere must never be suggested. */
const RULES: [RegExp, Verdict][] = [
  [
    /salar|wage|payroll|bonus|overtime/i,
    { kind: "indirect", choice: "excluded", reason: "Labor is already counted from attendance." },
  ],
  [
    /raw material|freight|import|customs|clearing|shipping|container|offload|purchase/i,
    { kind: "indirect", choice: "excluded", reason: "Belongs to the raw material cost." },
  ],
  [
    /revaluation|rounding|round off|exchange|discount|transfer charge|fixing|payable|receivable|deposit/i,
    { kind: "indirect", choice: "excluded", reason: "A correction or balance, not a running cost." },
  ],
  [/personal|private|drawing/i, { kind: "indirect", choice: "excluded", reason: "Personal, not the factory's." }],
  [/shop|store|retail|branch/i, { kind: "indirect", choice: "check", reason: "May belong to the shops." }],
  [/equipment/i, { kind: "other_direct", choice: "suggested", reason: "Equipment and repairs." }],
  [/diesel|fuel|generator/i, { kind: "generator", choice: "suggested", reason: "Generator and fuel." }],
  [/electric/i, { kind: "electricity", choice: "suggested", reason: "Electricity." }],
  [/packag|packing|wrapping|strapping/i, { kind: "packaging", choice: "suggested", reason: "Packaging." }],
  [
    /factory expense|maintenance|repair|forklift|spare|cleaning/i,
    { kind: "other_direct", choice: "suggested", reason: "Running the factory." },
  ],
  [
    /\brent|insurance|telecom|telephone|internet|security|licen[cs]e|government|water/i,
    { kind: "indirect", choice: "suggested", reason: "Overhead." },
  ],
];
const UNSURE: Verdict = { kind: "indirect", choice: "check", reason: "Only you know what is booked here." };

export function classifyExpense(name: string): Pick<ExpenseSuggestion, "kind" | "behaviour" | "choice" | "reason"> {
  const verdict = RULES.find(([pattern]) => pattern.test(name))?.[1] ?? UNSURE;
  const moves = verdict.kind === "electricity" || verdict.kind === "packaging";
  return { ...verdict, behaviour: moves ? "variable" : "fixed" };
}

const DAYS = 90;
const ORDER = { suggested: 0, check: 1, excluded: 2 } as const;

export async function loadExpenseSuggestions(companyId: number): Promise<ExpenseSuggestion[]> {
  const { today } = await loadFactoryClock(companyId);
  const accounts = resultRows<{ id: number }>(
    await db.execute(sql`
      SELECT id FROM ledger_accounts
       WHERE company_id = ${companyId} AND deleted_at IS NULL AND active AND account_type ILIKE '%expense%' LIMIT 1000`)
  );
  if (accounts.length === 0) return [];
  const rows = await loadBalanceRows(db, {
    companyId,
    kind: "ledger",
    ids: accounts.map((account) => Number(account.id)),
    from: addDays(today, 1 - DAYS),
    asOf: today,
    excludeFiscalClose: true,
  });
  return rows
    .flatMap(({ id, name, periodDebit, periodCredit }): ExpenseSuggestion[] => {
      const monthly = out(periodDebit.minus(periodCredit).times(30).div(DAYS)) ?? 0;
      return id === null || monthly === 0 ? [] : [{ accountId: id, name, monthly, ...classifyExpense(name) }];
    })
    .sort((a, b) => ORDER[a.choice] - ORDER[b.choice] || b.monthly - a.monthly);
}
