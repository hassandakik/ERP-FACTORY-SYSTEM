/** The figures above the break-even report; the owner dashboard shows some of them too. */
import { clockMinuteFor, formatMinute } from "@shared/factoryIntelligence/calendar";
import type { ReportKpi } from "@shared/factoryIntelligence/report";
import { dec, minus, times } from "./decimal";
import { type BreakEvenModel, dayForecast } from "./breakEvenModel";
import { expensesConfigured } from "./expenseSetup";
import { kpi, profitTone, textKpi } from "./reportBuilder";
import type { ReportContext } from "./reportContext";

export function reachText(context: ReportContext, point: BreakEvenModel): string {
  const { result, model } = point;
  if (!expensesConfigured(context.config)) return "Not known yet";
  if (result.achievable === false) return "Cannot be reached";
  if (result.remainingKg === null) return "Not enough data";
  if (result.remainingKg.isZero()) return "Already reached";
  if (context.from !== context.today || context.to !== context.today) return "Shown for today only";
  const { perMinute, elapsed } = dayForecast(context, model.totals.kg);
  if (!perMinute?.gt(0)) return "Waiting for production";
  const clock = clockMinuteFor(context.config.schedule, result.remainingKg.div(perMinute).plus(elapsed).toNumber());
  return clock === null ? "Not today at this pace" : formatMinute(clock);
}

/** What a KG costs and brings in, and the cost that does not move with output. */
function rateKpis(context: ReportContext, point: BreakEvenModel): ReportKpi[] {
  const { result, rates, dailyFixed } = point;
  const estimated = "estimated" as const;
  return [
    kpi("fixed_day", "Fixed cost per working day", dailyFixed, {
      kind: "money",
      source: estimated,
      note: "Fixed cost of the period ÷ its working days.",
      table: "split",
    }),
    kpi("fixed_month", "Fixed cost per month", times(dailyFixed, dec(context.config.schedule.monthlyOperatingDays)), {
      kind: "money",
      source: estimated,
      note: "Daily fixed cost × monthly operating days.",
    }),
    kpi("variable_kg", "Variable cost per KG", rates.variablePerKg, {
      kind: "rate",
      source: estimated,
      note: "Material, waste and variable costs ÷ KG.",
      table: "split",
    }),
    kpi("value_kg", "Average value per KG", rates.valuePerKg, {
      kind: "rate",
      source: estimated,
      note: "Weighted by what was actually produced; bales without a price are left out.",
    }),
    kpi(
      "contribution_kg",
      "Contribution per KG",
      result.contributionPerKg === null ? null : dec(result.contributionPerKg.toString()),
      { kind: "rate", source: estimated, note: "Average value less variable cost per KG." }
    ),
  ];
}

export function breakEvenKpis(context: ReportContext, point: BreakEvenModel): ReportKpi[] {
  const { result, model } = point;
  const { kg } = model.totals;
  const today = context.from === context.today && context.to === context.today;
  const forecast = today ? dayForecast(context, kg).endOfDayKg : null;
  const above = times(minus(kg, result.breakEvenKg), result.contributionPerKg);
  const estimated = "estimated" as const;
  const complete = expensesConfigured(context.config);
  return [
    kpi(
      "achievement",
      complete ? "Break-even achievement" : "Break-even achievement (labor only)",
      result.achievementPercent,
      {
        kind: "percent",
        source: estimated,
        note: complete
          ? "Actual KG ÷ break-even KG."
          : "Actual KG ÷ break-even KG. No factory expense is counted yet, so the real break-even is higher.",
        tone:
          result.achievementPercent === null || !complete
            ? undefined
            : result.achievementPercent.gte(100)
              ? "good"
              : "warn",
        table: "history",
      }
    ),
    kpi("break_even_kg", "Break-even KG", result.breakEvenKg, {
      kind: "kg",
      source: estimated,
      note: "Fixed cost ÷ contribution per KG.",
      table: "split",
    }),
    kpi("break_even_bales", "Break-even bales", result.breakEvenBales, {
      kind: "bales",
      source: estimated,
      note: "Break-even KG ÷ average KG per bale.",
    }),
    kpi("break_even_value", "Break-even value", result.breakEvenValue, {
      kind: "money",
      source: estimated,
      note: "Break-even KG × average value per KG.",
    }),
    kpi("actual_kg", "Actual KG", kg, {
      kind: "kg",
      source: "recorded",
      note: "Finished bales of the period.",
      table: "history",
    }),
    kpi("remaining_kg", "Remaining KG", result.remainingKg, {
      kind: "kg",
      source: estimated,
      note: "Never below zero.",
    }),
    textKpi(
      "reach_time",
      "Expected to reach at",
      reachText(context, point),
      "At today's average pace, within the working hours."
    ),
    ...rateKpis(context, point),
    kpi("above", "Profit above break-even", above, {
      kind: "money",
      source: estimated,
      note: "KG above break-even × contribution. Negative while below it.",
      tone: complete ? profitTone(above) : undefined,
    }),
    kpi("forecast", "End-of-day surplus or shortfall", minus(forecast, result.breakEvenKg), {
      kind: "kg",
      source: estimated,
      note: "Today's forecast output less break-even KG.",
    }),
  ];
}
