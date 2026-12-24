/** Material and expense amounts of a period: read from mix batches, waste entries and posted vouchers. */
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import {
  addDays,
  countWorkdays,
  daysBetween,
  monthEnd,
  monthOf,
  monthStart,
} from "@shared/factoryIntelligence/calendar";
import type { ExpenseKind, ExpenseRule, IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { db } from "../../db";
import { firstRow } from "../../lib/queryResult";
import { loadBalanceRows } from "../accounting/balances/ledgerBalanceEngine";
import { getFactoryBalanceOnTableSnapshot } from "../factory/productionBalanceOnTable";
import { type Amount, dec, known, ZERO } from "./decimal";
import { once, partialDay, type ReportContext } from "./reportContext";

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

/** The period cut where the share of a month changes: the first month, the full months between, the last month. */
function spreadRanges(from: string, to: string): { start: string; end: string; partial: boolean }[] {
  const first = { start: monthStart(from), end: monthEnd(from), partial: true };
  if (monthOf(from) === monthOf(to)) return [first];
  const last = { start: monthStart(to), end: monthEnd(to), partial: true };
  const middle = { start: addDays(first.end, 1), end: addDays(last.start, -1), partial: false };
  return middle.start <= middle.end ? [first, middle, last] : [first, last];
}

const RECENT_DAYS = 90;

/** Where the postings are read, and the part of them that belongs to the period. */
function postingRanges(context: ReportContext): { start: string; end: string; share: Decimal }[] {
  const { from, to, config, today } = context;
  const { schedule } = config;
  const whole = [{ start: from, end: to, share: dec(1) }];
  if (config.expenses.allocation === "recorded_date") return whole;
  if (config.expenses.allocation === "recent_average") {
    if (daysBetween(from, to) + 1 >= RECENT_DAYS) return whole;
    const end = to > today ? today : to;
    const start = addDays(end, 1 - RECENT_DAYS);
    return [{ start, end, share: dec(startedWorkdays(context)).div(Math.max(1, countWorkdays(start, end, schedule))) }];
  }
  // A day in progress carries only the part of its share that has passed.
  const partial = partialDay(context);
  const missing = partial ? 1 - partial.share : 0;
  return spreadRanges(from, to).map((range) => {
    if (!range.partial) return { ...range, share: dec(1) };
    const full = spreadShare(range, { from, to }, today, schedule);
    if (!partial || missing === 0 || partial.day < range.start || partial.day > range.end)
      return { ...range, share: full };
    return {
      ...range,
      share: full.minus(spreadShare(range, { from: partial.day, to: partial.day }, today, schedule).times(missing)),
    };
  });
}

/** Posted movement of the classified accounts, debits less credits, from the ERP's own balance engine. */
export async function loadExpenseLines(context: ReportContext): Promise<ExpenseLine[]> {
  const { companyId, config } = context;
  const { rules } = config.expenses;
  if (rules.length === 0) return [];
  const found = new Map<number, { name: string; amount: Decimal }>();
  for (const range of postingRanges(context)) {
    const accounts = await loadBalanceRows(db, {
      companyId,
      kind: "ledger",
      ids: rules.map((rule) => rule.accountId),
      from: range.start,
      asOf: range.end,
      excludeFiscalClose: true,
    });
    for (const { id, name, periodDebit, periodCredit } of accounts) {
      if (id === null) continue;
      const amount = periodDebit.minus(periodCredit).times(range.share);
      found.set(id, { name, amount: (found.get(id)?.amount ?? ZERO).plus(amount) });
    }
  }
  return rules.flatMap((rule) => {
    const account = found.get(rule.accountId);
    return account ? [{ accountId: rule.accountId, account: account.name, rule, amount: account.amount }] : [];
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

/** Working days of the period so far: a day in progress counts for the part of it that has passed, future days not at all. */
export function startedWorkdays(context: Parameters<typeof partialDay>[0]): number {
  const to = context.to > context.today ? context.today : context.to;
  if (daysBetween(context.from, to) < 0) return 0;
  const partial = partialDay(context);
  return countWorkdays(context.from, to, context.config.schedule) - (partial ? 1 - partial.share : 0);
}
