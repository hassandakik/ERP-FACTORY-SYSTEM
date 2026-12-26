import type Decimal from "decimal.js";
import { elapsedMinutes, scheduledMinutes } from "@shared/factoryIntelligence/calendar";
import { type ReportContext } from "./reportContext";

/** A bill posted on one day belongs to the whole month, so break-even always spreads expenses. */
export function spreadContext(context: ReportContext): ReportContext {
  const { config } = context;
  if (config.expenses.allocation === "recent_average") return context;
  return { ...context, config: { ...config, expenses: { ...config.expenses, allocation: "monthly_spread" } } };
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
