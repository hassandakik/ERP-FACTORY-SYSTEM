/** The one figure and sentence each page opens with. Every number here is also one of the page's own figures. */
import type Decimal from "decimal.js";
import type { ReportHeadline } from "@shared/factoryIntelligence/report";
import type { BreakEvenModel } from "./breakEvenModel";
import { reachText } from "./breakEvenKpis";
import { type Amount, dec, minus, percentOf, ratio, spoken } from "./decimal";
import { expensesConfigured } from "./expenseSetup";
import type { ProfitTotals } from "./profitModel";
import { cell, profitTone } from "./reportBuilder";
import { comparisonName, dayInProgress, dayName, type ReportContext } from "./reportContext";
import { type FactoryTarget, statusTone, targetStatus } from "./targetPlan";

type Dates = { from: string; to: string };

/** "12% more than yesterday by 14:05". */
function against(context: ReportContext, now: Amount, before: Amount, previous: Dates | null): string | null {
  const change = percentOf(minus(now, before), before);
  if (change === null || previous === null) return null;
  const name = comparisonName(context, previous);
  const period = name.charAt(0).toLowerCase() + name.slice(1);
  if (change.abs().lt(1)) return `about the same as ${period}`;
  return `${spoken(change.abs())}% ${change.isNegative() ? "less" : "more"} than ${period}`;
}

const sentence = (parts: (string | null)[]) => {
  const text = parts.filter((part) => part !== null).join(". ");
  return text === "" ? "" : `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
};

const ARTICLE: Partial<Record<string, string>> = { target: "the target", "typical days": "typical days" };

/** What a day is measured against, in words. */
function goalName({ from, to }: Dates, { source }: FactoryTarget): string {
  if (source !== "typical") return "target";
  return from === to ? `typical ${dayName(from).split(" ")[0]}` : "typical days";
}

function fullGoal(kg: Decimal, full: Amount, goal: string): Pick<ReportHeadline, "progress"> {
  if (!full?.gt(0)) return {};
  const label = goal === "target" ? "Full target" : goal === "typical days" ? "Typical days" : `A full ${goal}`;
  return { progress: { label, value: kg.toNumber(), goal: full.toDecimalPlaces(0).toNumber(), kind: "kg" } };
}

export function productionHeadline(
  context: ReportContext,
  made: { kg: Decimal; bales: number },
  target: FactoryTarget,
  before?: { kg: Decimal; period: Dates }
): ReportHeadline {
  const achievement = percentOf(made.kg, target.kg.due);
  const gap = minus(made.kg, target.kg.due);
  const running = dayInProgress(context);
  const goal = goalName(context, target);
  const comparison = before ? against(context, made.kg, before.kg, before.period) : null;
  const versus =
    gap === null
      ? null
      : `${spoken(gap.abs())} KG ${gap.isNegative() ? "behind" : "ahead of"} ${ARTICLE[goal] ?? `a ${goal}`}${running ? " at this time" : ""}`;
  return {
    tone: statusTone(targetStatus(achievement, context.config.targets)),
    label: context.from === context.today ? `Produced today${running ? " so far" : ""}` : "Produced",
    value: cell(made.kg, "kg"),
    kind: "kg",
    text: sentence([`${spoken(made.bales)} bales`, versus, comparison]),
    ...fullGoal(made.kg, target.kg.full, goal),
  };
}

export function profitHeadline(
  context: ReportContext,
  totals: ProfitTotals,
  previous: { totals: ProfitTotals; period: Dates } | null
): ReportHeadline {
  const complete = expensesConfigured(context.config);
  return {
    tone: profitTone(totals.operatingProfit),
    label: complete ? "Estimated profit" : "Estimated profit before factory expenses",
    value: cell(totals.operatingProfit, "money"),
    kind: "money",
    text: sentence([
      totals.marginPercent === null ? null : `${spoken(totals.marginPercent, 1)}% of the production value`,
      previous ? against(context, totals.operatingProfit, previous.totals.operatingProfit, previous.period) : null,
      complete ? null : "Rent, diesel, maintenance and other expenses are not in it yet",
    ]),
  };
}

function breakEvenVerdict(context: ReportContext, point: BreakEvenModel): string {
  const { result } = point;
  if (result.achievable === false)
    return "The value of a KG does not cover its variable cost, so more output does not help";
  if (result.remainingKg === null) return "There is not enough information to say when costs are covered";
  if (!expensesConfigured(context.config))
    return "Only labor is counted as a fixed cost. Choose the factory's expense accounts to see the real break-even";
  if (result.remainingKg.isZero()) return "Costs are covered; everything made from here on is profit";
  const reach = reachText(context, point);
  return `${spoken(dec(result.remainingKg.toString()))} KG still to make${/^\d/.test(reach) ? `, expected at ${reach}` : ""}`;
}

export function breakEvenHeadline(context: ReportContext, point: BreakEvenModel): ReportHeadline {
  const { result, model } = point;
  const complete = expensesConfigured(context.config);
  const goal = result.breakEvenKg?.toDecimalPlaces(0).toNumber() ?? null;
  const reached = result.remainingKg?.isZero() ?? false;
  return {
    ...(complete ? { tone: reached ? ("good" as const) : ("warn" as const) } : {}),
    label: complete ? "Break-even" : "Break-even on labor only",
    value: cell(result.breakEvenKg ? dec(result.breakEvenKg.toString()) : null, "kg"),
    kind: "kg",
    text: sentence([breakEvenVerdict(context, point)]),
    ...(complete && goal !== null && goal > 0
      ? { progress: { label: "Break-even", value: model.totals.kg.toNumber(), goal, kind: "kg" as const } }
      : {}),
  };
}

export function laborHeadline(
  context: ReportContext,
  perKg: Amount,
  previousPerKg: Amount,
  previous: Dates | null
): ReportHeadline {
  const change = minus(perKg, previousPerKg);
  return {
    ...(change === null || change.isZero()
      ? {}
      : { tone: change.isNegative() ? ("good" as const) : ("warn" as const) }),
    label: "Labor in every KG",
    value: cell(perKg, "rate"),
    kind: "rate",
    text: sentence([
      perKg === null ? "Nothing was produced to divide the labor by" : null,
      against(context, perKg, previousPerKg, previous),
      dayInProgress(context) ? "Today's pay is counted up to this minute" : null,
    ]),
  };
}

export function agingHeadline(total: { bales: string; over90: string; oldest: string | null }): ReportHeadline {
  const old = dec(total.over90);
  const share = ratio(old.times(100), dec(total.bales));
  return {
    tone: old.gt(0) ? "warn" : "good",
    label: "Bales older than 90 days",
    value: cell(old, "bales"),
    kind: "bales",
    text: sentence([
      share === null
        ? "No finished bales are in stock"
        : `${spoken(share, 1)}% of the ${spoken(Number(total.bales))} bales in stock`,
      total.oldest === null ? null : `The oldest was made ${spoken(Number(total.oldest))} days ago`,
    ]),
  };
}

export function deadStockHeadline(
  dead: { items: number; bales: number; atRisk: number },
  demandDays: number
): ReportHeadline {
  return {
    tone: dead.items > 0 ? "warn" : "good",
    label: "Potential dead stock",
    value: dead.bales,
    kind: "bales",
    text:
      dead.items > 0
        ? `${spoken(dead.items)} items with no or almost no sale in the last ${demandDays} days. Look at these first.`
        : dead.atRisk > 0
          ? `${spoken(dead.atRisk)} ${dead.atRisk === 1 ? "item is" : "items are"} at risk of becoming dead stock.`
          : "No item in stock is dead or at risk.",
  };
}

export function planningHeadline(plan: {
  bales: number;
  companies: number;
  days: number | null;
  high: number;
}): ReportHeadline {
  return {
    ...(plan.high > 0 ? { tone: "warn" as const } : {}),
    label: "Bales to produce",
    value: plan.bales,
    kind: "bales",
    text: sentence([
      `For ${plan.companies} ${plan.companies === 1 ? "company" : "companies"}`,
      plan.bales === 0 ? "Their stock and what is on the way already cover the sales pace" : null,
      plan.days === null || plan.bales === 0 ? null : `About ${spoken(plan.days, 1)} working days of output`,
      plan.high > 0 ? `${spoken(plan.high)} lines are urgent` : null,
      "Suggestions only",
    ]),
  };
}

export function reconciliationHeadline(counts: {
  unexplained: number;
  agree: number;
  open: number;
  problems: number;
}): ReportHeadline {
  const { unexplained, agree, open, problems } = counts;
  return {
    tone: unexplained > 0 ? "bad" : agree > 0 ? "good" : "warn",
    label: "Unexplained differences",
    value: unexplained,
    kind: "count",
    text: sentence([
      `${agree} ${agree === 1 ? "balance agrees" : "balances agree"} with a separate record`,
      open > 0 ? `${open} cannot be verified without a count` : null,
      problems > 0 ? `${spoken(problems)} records are worth checking` : null,
    ]),
  };
}
