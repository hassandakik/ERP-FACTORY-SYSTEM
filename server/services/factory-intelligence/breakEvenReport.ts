/** Break-even Calculator: what must be produced to cover fixed cost, and when today should get there. */
import type Decimal from "decimal.js";
import { breakEven } from "@shared/factoryIntelligence/breakEven";
import {
  addDays,
  clockMinuteFor,
  countWorkdays,
  daysBetween,
  formatMinute,
  isWorkday,
} from "@shared/factoryIntelligence/calendar";
import type { BreakEvenReport, ReportKpi } from "@shared/factoryIntelligence/report";
import { type Amount, dec, minus, out, ratio, times, ZERO } from "./decimal";
import { loadProfitModel, type ProfitModel } from "./profitModel";
import { cell, col, kpi, profitTone, report, textKpi } from "./reportBuilder";
import { type ReportContext, warn, withPeriod } from "./reportContext";
import { spreadContext, unitRates, type BreakEvenModel, loadBreakEven, dayForecast } from "./breakEvenModel";

const HISTORY_DAYS = 14;

function reachText(context: ReportContext, point: BreakEvenModel): string {
  const { result, model } = point;
  if (result.achievable === false) return "Cannot be reached";
  if (result.remainingKg === null) return "Not enough data";
  if (result.remainingKg.isZero()) return "Already reached";
  if (context.from !== context.today || context.to !== context.today) return "Shown for today only";
  const { perMinute, elapsed } = dayForecast(context, model.totals.kg);
  if (!perMinute?.gt(0)) return "Waiting for production";
  const clock = clockMinuteFor(context.config.schedule, result.remainingKg.div(perMinute).plus(elapsed).toNumber());
  return clock === null ? "Not today at this pace" : formatMinute(clock);
}

function historyRows(context: ReportContext, model: ProfitModel) {
  const rates = unitRates(model);
  const workdays = countWorkdays(context.from, context.to, context.config.schedule);
  const fixed = ratio(model.totals.fixedCost, dec(workdays));
  return model.facts.day.map((day) => {
    const point = breakEven({
      ...rates,
      fixedCost: isWorkday(day.key, context.config.schedule) ? (fixed ?? ZERO) : ZERO,
      actualKg: day.kg,
    });
    return {
      key: day.key,
      label: day.key,
      kg: cell(day.kg, "kg"),
      break_even_kg: cell(point.breakEvenKg, "kg"),
      achievement: cell(point.achievementPercent, "percent"),
      surplus: cell(times(minus(day.kg, point.breakEvenKg), point.contributionPerKg), "money"),
    };
  });
}

function curveRows(point: BreakEvenModel) {
  const { rates, model, result } = point;
  const { valuePerKg, variablePerKg } = rates;
  if (valuePerKg === null || variablePerKg === null) return [];
  const top = (result.breakEvenKg?.gt(model.totals.kg) ? dec(result.breakEvenKg.toString()) : model.totals.kg).times(
    1.25
  );
  if (top.isZero()) return [];
  return Array.from({ length: 11 }, (_, step) => {
    const kg = top.times(step).div(10);
    return {
      label: cell(kg, "bales"),
      value: cell(kg.times(valuePerKg), "money"),
      cost: cell(kg.times(variablePerKg).plus(model.totals.fixedCost), "money"),
    };
  });
}

function costSplit(point: BreakEvenModel) {
  const { totals, workdays } = point.model;
  const labor = (totals.labor.direct ?? ZERO).plus(totals.labor.indirect ?? ZERO);
  const laborFixed = totals.fixedCost.minus(totals.parts.reduce((sum, part) => sum.plus(part.fixed), ZERO));
  const row = (line: string, fixed: Decimal, variable: Amount) => ({
    line,
    fixed: cell(fixed, "money"),
    variable: cell(variable, "money"),
    fixed_day: cell(ratio(fixed, dec(workdays)), "money"),
  });
  return [
    row("Raw material and waste", ZERO, totals.materialCost?.plus(totals.wasteCost ?? 0) ?? null),
    row("Labor", laborFixed, labor.minus(laborFixed)),
    ...totals.parts.map((part) =>
      row(
        {
          electricity: "Electricity",
          generator: "Generator and diesel",
          packaging: "Packaging",
          other_direct: "Other direct costs",
          indirect: "Indirect expenses",
        }[part.kind],
        part.fixed,
        part.source === "missing" ? null : part.variable
      )
    ),
    row("Total", totals.fixedCost, totals.variableCost),
  ];
}

export function breakEvenKpis(context: ReportContext, point: BreakEvenModel): ReportKpi[] {
  const { result, rates, model, dailyFixed } = point;
  const { kg } = model.totals;
  const today = context.from === context.today && context.to === context.today;
  const forecast = today ? dayForecast(context, kg).endOfDayKg : null;
  const above = times(minus(kg, result.breakEvenKg), result.contributionPerKg);
  const estimated = "estimated" as const;
  return [
    kpi(
      "achievement",
      "Break-even achievement",
      result.achievementPercent,
      "percent",
      estimated,
      "Actual KG ÷ break-even KG.",
      {
        tone: result.achievementPercent === null ? undefined : result.achievementPercent.gte(100) ? "good" : "warn",
        table: "history",
      }
    ),
    kpi("break_even_kg", "Break-even KG", result.breakEvenKg, "kg", estimated, "Fixed cost ÷ contribution per KG.", {
      table: "split",
    }),
    kpi(
      "break_even_bales",
      "Break-even bales",
      result.breakEvenBales,
      "bales",
      estimated,
      "Break-even KG ÷ average KG per bale."
    ),
    kpi(
      "break_even_value",
      "Break-even value",
      result.breakEvenValue,
      "money",
      estimated,
      "Break-even KG × average value per KG."
    ),
    kpi("actual_kg", "Actual KG", kg, "kg", "recorded", "Finished bales of the period.", { table: "history" }),
    kpi("remaining_kg", "Remaining KG", result.remainingKg, "kg", estimated, "Never below zero."),
    textKpi(
      "reach_time",
      "Expected to reach at",
      reachText(context, point),
      "At today's average pace, within the working hours."
    ),
    kpi(
      "fixed_day",
      "Fixed cost per working day",
      dailyFixed,
      "money",
      estimated,
      "Fixed cost of the period ÷ its working days.",
      { table: "split" }
    ),
    kpi(
      "fixed_month",
      "Fixed cost per month",
      times(dailyFixed, dec(context.config.schedule.monthlyOperatingDays)),
      "money",
      estimated,
      "Daily fixed cost × monthly operating days."
    ),
    kpi(
      "variable_kg",
      "Variable cost per KG",
      rates.variablePerKg,
      "rate",
      estimated,
      "Material, waste and variable costs ÷ KG.",
      { table: "split" }
    ),
    kpi(
      "value_kg",
      "Average value per KG",
      rates.valuePerKg,
      "rate",
      estimated,
      "Weighted by what was actually produced; bales without a price are left out."
    ),
    kpi(
      "contribution_kg",
      "Contribution per KG",
      result.contributionPerKg === null ? null : dec(result.contributionPerKg.toString()),
      "rate",
      estimated,
      "Average value less variable cost per KG."
    ),
    kpi(
      "above",
      "Profit above break-even",
      above,
      "money",
      estimated,
      "KG above break-even × contribution. Negative while below it.",
      { tone: profitTone(above) }
    ),
    kpi(
      "forecast",
      "End-of-day surplus or shortfall",
      minus(forecast, result.breakEvenKg),
      "kg",
      estimated,
      "Today's forecast output less break-even KG."
    ),
  ];
}

export async function breakEvenReport(request: ReportContext): Promise<BreakEvenReport> {
  const context = spreadContext(request);
  const point = await loadBreakEven(context);
  if (point.result.achievable === false)
    warn(
      context,
      "break_even_impossible",
      "Break-even cannot be reached: the average value per KG does not exceed the variable cost per KG.",
      "critical"
    );
  const short = daysBetween(context.from, context.to) < HISTORY_DAYS - 1;
  const historyContext = short ? withPeriod(context, addDays(context.to, 1 - HISTORY_DAYS), context.to) : context;
  const history = historyRows(historyContext, short ? await loadProfitModel(historyContext) : point.model);
  const { valuePerKg, variablePerKg, kgPerBale } = point.rates;
  const base = report(context, "break-even", {
    kpis: breakEvenKpis(context, point),
    charts: [
      {
        id: "progress",
        title: "Progress to break-even",
        type: "progress",
        kind: "kg",
        labelKey: "label",
        series: [
          { key: "actual", label: "Actual KG" },
          { key: "target", label: "Break-even KG" },
        ],
        rows: [
          { label: "Period", actual: cell(point.model.totals.kg, "kg"), target: cell(point.result.breakEvenKg, "kg") },
        ],
      },
      {
        id: "history",
        title: "Production and break-even by day",
        type: "bar",
        kind: "kg",
        labelKey: "label",
        series: [
          { key: "kg", label: "Produced KG" },
          { key: "break_even_kg", label: "Break-even KG" },
        ],
        rows: history,
      },
      {
        id: "curve",
        title: "Value and cost by KG produced",
        type: "line",
        kind: "money",
        labelKey: "label",
        series: [
          { key: "value", label: "Value" },
          { key: "cost", label: "Cost" },
        ],
        rows: curveRows(point),
      },
    ],
    tables: [
      {
        id: "split",
        title: "Fixed and variable cost",
        note: "A mixed account is divided by the variable share set for it, so no amount is counted twice.",
        columns: [
          col("line", "Cost"),
          col("fixed", "Fixed", "money"),
          col("fixed_day", "Fixed per working day", "money"),
          col("variable", "Variable", "money"),
        ],
        rows: costSplit(point),
      },
      {
        id: "history",
        title: "Achievement by day",
        note: "Uses the average rates and daily fixed cost of the days shown.",
        columns: [
          col("label", "Date"),
          col("kg", "Produced KG", "kg"),
          col("break_even_kg", "Break-even KG", "kg"),
          col("achievement", "Achievement %", "percent"),
          col("surplus", "Above break-even", "money"),
        ],
        rows: history,
        detail: { day: "key" },
      },
    ],
  });
  return {
    ...base,
    point: {
      fixedCost: point.model.totals.fixedCost.toNumber(),
      actualKg: point.model.totals.kg.toNumber(),
      valuePerKg: out(valuePerKg, 8),
      variablePerKg: out(variablePerKg, 8),
      kgPerBale: out(kgPerBale, 8),
    },
  };
}
