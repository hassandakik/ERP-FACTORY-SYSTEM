/** Break-even model shared by the calculator, the simulator and the owner dashboard. */
import type Decimal from "decimal.js";
import { breakEven, type BreakEvenResult } from "@shared/factoryIntelligence/breakEven";
import { addDays, elapsedMinutes, scheduledMinutes } from "@shared/factoryIntelligence/calendar";
import { type Amount, dec, ratio } from "./decimal";
import { totalFact } from "./productionFacts";
import { loadProfitModel, type ProfitModel } from "./profitModel";
import { type ReportContext, warn, withPeriod } from "./reportContext";

/** A bill posted on one day belongs to the whole month, so break-even always spreads expenses. */
export function spreadContext(context: ReportContext): ReportContext {
  const { config } = context;
  if (config.expenses.allocation === "recent_average") return context;
  return { ...context, config: { ...config, expenses: { ...config.expenses, allocation: "monthly_spread" } } };
}

/** What a day must cover does not grow with the clock, so break-even charges the whole day from its start. */
export const breakEvenContext = (context: ReportContext): ReportContext => ({
  ...spreadContext(context),
  wholeDay: true,
});

export function unitRates(model: ProfitModel) {
  const total = totalFact(model.facts);
  return {
    valuePerKg: ratio(total.value, total.kg.minus(total.unpricedKg)),
    variablePerKg: ratio(model.totals.variableCost, total.kg),
    kgPerBale: ratio(total.kg, dec(total.bales)),
  };
}

export interface BreakEvenModel {
  model: ProfitModel;
  rates: ReturnType<typeof unitRates>;
  result: BreakEvenResult;
  dailyFixed: Amount;
}

export async function loadBreakEven(context: ReportContext): Promise<BreakEvenModel> {
  const model = await loadProfitModel(context);
  let rates = unitRates(model);
  if (model.totals.kg.isZero()) {
    // Before the first bale of the period, the recent mix is the best available evidence.
    const recent = await loadProfitModel(withPeriod(context, addDays(context.from, -30), addDays(context.from, -1)));
    rates = unitRates(recent);
    warn(
      context,
      "rates_from_history",
      "Nothing is produced yet; value and cost per KG come from the previous 30 days.",
      "info"
    );
  }
  const result = breakEven({ ...rates, fixedCost: model.totals.fixedCost, actualKg: model.totals.kg });
  return { model, rates, result, dailyFixed: ratio(model.totals.fixedCost, dec(model.workdays)) };
}

/** End-of-day output at today's average pace, once the shift has started. */
export function dayForecast(context: Pick<ReportContext, "config" | "minuteNow">, kg: Decimal) {
  const elapsed = elapsedMinutes(context.config.schedule, context.minuteNow);
  if (elapsed <= 0) return { endOfDayKg: null, perHour: null, perMinute: null, elapsed };
  const perMinute = kg.div(elapsed);
  return {
    endOfDayKg: perMinute.times(scheduledMinutes(context.config.schedule)),
    perHour: perMinute.times(60),
    perMinute,
    elapsed,
  };
}
