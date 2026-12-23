/** Material and expense amounts of a period: read from mix batches, waste entries and posted vouchers. */
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { addDays, countWorkdays, daysBetween, monthEnd, monthStart } from "@shared/factoryIntelligence/calendar";
import type { ExpenseKind, ExpenseRule, IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { db } from "../../db";
import { firstRow, resultRows } from "../../lib/queryResult";
import { sqlArray } from "../../lib/sqlArray";
import { getFactoryBalanceOnTableSnapshot } from "../factory/productionBalanceOnTable";
import { type Amount, dec, known, ZERO } from "./decimal";
import { once, type ReportContext } from "./reportContext";

export interface MaterialFacts {
  introducedKg: Decimal;
  introducedCost: Decimal;
  uncostedBatches: number;
  wasteKg: Decimal;
  openingTableKg: Decimal;
  openingTableValue: Decimal;
  closingTableKg: Decimal;
  closingTableValue: Decimal;
  /** Cumulative weighted cost per KG through the end of the period, or null when no batch carries a cost. */
  ratePerKg: Amount;
}

export const loadMaterialFacts = (context: ReportContext): Promise<MaterialFacts> =>
  once(context, "MaterialFacts", readMaterialFacts);

async function readMaterialFacts(context: ReportContext): Promise<MaterialFacts> {
  const { companyId, from, to } = context;
  const [opening, closing, introducedResult, wasteResult] = await Promise.all([
    getFactoryBalanceOnTableSnapshot(companyId, addDays(from, -1)),
    getFactoryBalanceOnTableSnapshot(companyId, to),
    db.execute(sql`
      SELECT COALESCE(SUM(total_weight_kg), 0) AS kg, COALESCE(SUM(total_cost), 0) AS cost,
             COUNT(*) FILTER (WHERE COALESCE(total_cost, 0) = 0 AND total_weight_kg > 0) AS uncosted
        FROM factory_mix_batches
       WHERE company_id = ${companyId} AND carry_forward_from_id IS NULL AND deleted_at IS NULL
         AND COALESCE(batch_date, created_at::date) BETWEEN ${from}::date AND ${to}::date`),
    db.execute(sql`
      SELECT COALESCE(SUM(kg_waste), 0) AS kg FROM factory_waste_entries
       WHERE company_id = ${companyId} AND date BETWEEN ${from}::date AND ${to}::date`),
  ]);
  const introduced = firstRow(introducedResult) as { kg: string; cost: string; uncosted: string };
  const waste = firstRow(wasteResult) as { kg: string };
  return {
    introducedKg: dec(introduced.kg),
    introducedCost: dec(introduced.cost),
    uncostedBatches: Number(introduced.uncosted),
    wasteKg: dec(waste.kg),
    openingTableKg: dec(opening.weightKg),
    openingTableValue: dec(opening.value),
    closingTableKg: dec(closing.weightKg),
    closingTableValue: dec(closing.value),
    ratePerKg: closing.costPerKg > 0 ? dec(closing.batchRateDecimal.toString()) : null,
  };
}

export interface ExpenseLine {
  accountId: number;
  account: string;
  rule: ExpenseRule;
  amount: Decimal;
}

type AccountMonth = { account_id: number; name: string; month: string; whole: string; inside: string };

/** Working days of the month that carry its cost: through today for the month still running. */
export function spreadShare(
  month: { start: string; end: string },
  period: { from: string; to: string },
  today: string,
  schedule: IntelligenceConfig["schedule"]
): Decimal {
  const monthTo = today < month.end ? today : month.end;
  const from = period.from > month.start ? period.from : month.start;
  const to = period.to < monthTo ? period.to : monthTo;
  const all = monthTo < month.start ? 0 : countWorkdays(month.start, monthTo, schedule);
  if (all === 0 || to < from) return ZERO;
  return dec(countWorkdays(from, to, schedule)).div(all);
}

/** Posted, non-optional voucher lines of the classified accounts, debits less credits, in base currency. */
export async function loadExpenseLines(context: ReportContext): Promise<ExpenseLine[]> {
  const { companyId, from, to, config, today } = context;
  const { rules, allocation } = config.expenses;
  if (rules.length === 0) return [];
  const rows = resultRows<AccountMonth>(
    await db.execute(sql`
      SELECT la.id AS account_id, la.name, to_char(v.voucher_date, 'YYYY-MM') AS month,
             SUM(COALESCE(ve.base_debit_amount, ve.debit_amount, 0) - COALESCE(ve.base_credit_amount, ve.credit_amount, 0)) AS whole,
             COALESCE(SUM(COALESCE(ve.base_debit_amount, ve.debit_amount, 0) - COALESCE(ve.base_credit_amount, ve.credit_amount, 0))
               FILTER (WHERE v.voucher_date BETWEEN ${from}::date AND ${to}::date), 0) AS inside
        FROM ledger_accounts la
        JOIN voucher_entries ve ON ve.ledger_account_id = la.id
        JOIN vouchers v ON v.id = ve.voucher_id AND v.company_id = ${companyId}
         AND v.deleted_at IS NULL AND COALESCE(v.optional, false) = false
       WHERE la.company_id = ${companyId} AND la.id = ANY(${sqlArray(rules.map((rule) => rule.accountId))})
         AND v.voucher_date BETWEEN ${monthStart(from)}::date AND ${monthEnd(to)}::date
       GROUP BY la.id, la.name, 3`)
  );
  const byAccount = new Map<number, { name: string; amount: Decimal }>();
  for (const row of rows) {
    const start = `${row.month}-01`;
    const amount =
      allocation === "recorded_date"
        ? dec(row.inside)
        : dec(row.whole).times(spreadShare({ start, end: monthEnd(start) }, { from, to }, today, config.schedule));
    const entry = byAccount.get(Number(row.account_id));
    byAccount.set(Number(row.account_id), { name: row.name, amount: (entry?.amount ?? ZERO).plus(amount) });
  }
  return rules.flatMap((rule) => {
    const found = byAccount.get(rule.accountId);
    return found ? [{ accountId: rule.accountId, account: found.name, rule, amount: found.amount }] : [];
  });
}

export interface CostPart {
  kind: ExpenseKind;
  amount: Amount;
  fixed: Decimal;
  variable: Decimal;
  source: "recorded" | "estimated" | "missing";
}

/**
 * One amount per kind. Classified accounts win; an assumption is used only where no account is
 * classified; with neither, the amount is unknown rather than zero.
 */
export function expenseParts(
  config: IntelligenceConfig["expenses"],
  lines: readonly ExpenseLine[],
  driver: { kg: Decimal; bales: number; workdays: number; monthlyOperatingDays: number }
): CostPart[] {
  const { assumptions } = config;
  const assumed: Record<ExpenseKind, { amount: Amount; behaviour: "fixed" | "variable" }> = {
    electricity: { amount: known(assumptions.electricityPerKg)?.times(driver.kg) ?? null, behaviour: "variable" },
    generator: { amount: known(assumptions.generatorPerDay)?.times(driver.workdays) ?? null, behaviour: "fixed" },
    packaging: { amount: known(assumptions.packagingPerBale)?.times(driver.bales) ?? null, behaviour: "variable" },
    other_direct: { amount: known(assumptions.otherDirectPerKg)?.times(driver.kg) ?? null, behaviour: "variable" },
    indirect: {
      amount: known(assumptions.indirectPerMonth)?.div(driver.monthlyOperatingDays).times(driver.workdays) ?? null,
      behaviour: "fixed",
    },
  };
  return (Object.keys(assumed) as ExpenseKind[]).map((kind): CostPart => {
    const rules = config.rules.filter((rule) => rule.kind === kind);
    if (rules.length > 0) {
      let amount: Decimal = ZERO;
      let variable: Decimal = ZERO;
      for (const line of lines.filter((entry) => entry.rule.kind === kind)) {
        amount = amount.plus(line.amount);
        const { behaviour, variablePercent } = line.rule;
        const share = behaviour === "variable" ? 100 : behaviour === "fixed" ? 0 : variablePercent;
        variable = variable.plus(line.amount.times(share).div(100));
      }
      return { kind, amount, fixed: amount.minus(variable), variable, source: "recorded" };
    }
    const { amount, behaviour } = assumed[kind];
    if (amount === null) return { kind, amount, fixed: ZERO, variable: ZERO, source: "missing" };
    return behaviour === "fixed"
      ? { kind, amount, fixed: amount, variable: ZERO, source: "estimated" }
      : { kind, amount, fixed: ZERO, variable: amount, source: "estimated" };
  });
}

/** Working days of the period that have started; future days carry no cost yet. */
export function startedWorkdays(context: Pick<ReportContext, "from" | "to" | "today" | "config">): number {
  const to = context.to > context.today ? context.today : context.to;
  return daysBetween(context.from, to) < 0 ? 0 : countWorkdays(context.from, to, context.config.schedule);
}
