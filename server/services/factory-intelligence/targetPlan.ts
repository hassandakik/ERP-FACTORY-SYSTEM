/**
 * Targets for a period. The pressing hall's own hourly targets always win for the factory total; extra
 * analytical targets live in their own table and never change the pressing or worker targets.
 */
import type Decimal from "decimal.js";
import { and, desc, eq, isNull, lte, or, gte } from "drizzle-orm";
import { factoryIntelligenceTargets } from "@shared/schema";
import { eachDay, elapsedMinutes, isWorkday, scheduledMinutes } from "@shared/factoryIntelligence/calendar";
import type { IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { db } from "../../db";
import { pressingWeeklyScheduleForDay } from "../../routes/factory/pressing-report/pressingDailySchedule";
import { mergePressingHourlyTargets } from "../../routes/factory/pressing-report/pressingHourlyTargetRules";
import { type Amount, dec, known, sumKnown, ZERO } from "./decimal";
import { loadFactoryClock, type ReportContext } from "./reportContext";

export type StoredTarget = typeof factoryIntelligenceTargets.$inferSelect;
type Schedule = IntelligenceConfig["schedule"];

export async function loadStoredTargets(companyId: number, from: string, to: string): Promise<StoredTarget[]> {
  return db
    .select()
    .from(factoryIntelligenceTargets)
    .where(
      and(
        eq(factoryIntelligenceTargets.companyId, companyId),
        lte(factoryIntelligenceTargets.effectiveFrom, to),
        or(isNull(factoryIntelligenceTargets.effectiveTo), gte(factoryIntelligenceTargets.effectiveTo, from))
      )
    )
    .orderBy(desc(factoryIntelligenceTargets.effectiveFrom), desc(factoryIntelligenceTargets.id))
    .limit(5000);
}

/** One stored target as an amount per working day. */
export function perWorkday(amount: Amount, period: string, schedule: Schedule): Amount {
  if (amount === null) return null;
  if (period === "hour") return amount.times(scheduledMinutes(schedule)).div(60);
  if (period === "week") return amount.div(schedule.workdays.length);
  if (period === "month") return amount.div(schedule.monthlyOperatingDays);
  return amount;
}

/** Share of a day's target that should be done by now: all of a past day, none of a future one. */
export function dayShare(day: string, context: Pick<ReportContext, "today" | "minuteNow" | "config">): Decimal {
  if (day < context.today) return dec(1);
  if (day > context.today) return ZERO;
  const { schedule } = context.config;
  return dec(elapsedMinutes(schedule, context.minuteNow)).div(scheduledMinutes(schedule));
}

export interface Target {
  /** Whole period. */
  full: Amount;
  /** What should be done by now. */
  due: Amount;
}
export const NO_TARGET: Target = { full: null, due: null };

function addTo(target: Target, amount: Amount, share: Decimal): Target {
  return amount === null
    ? target
    : { full: (target.full ?? ZERO).plus(amount), due: (target.due ?? ZERO).plus(amount.times(share)) };
}

export function storedTarget(
  context: ReportContext,
  rows: readonly StoredTarget[],
  dimension: string,
  key: string
): { kg: Target; bales: Target } {
  const mine = rows.filter((row) => row.dimension === dimension && row.dimensionKey === key);
  let kg = NO_TARGET;
  let bales = NO_TARGET;
  if (mine.length === 0) return { kg, bales };
  const { schedule } = context.config;
  for (const day of eachDay(context.from, context.to)) {
    if (!isWorkday(day, schedule)) continue;
    // Newest first, so the first row that covers the day is the one in force.
    const row = mine.find(
      (entry) => entry.effectiveFrom <= day && (entry.effectiveTo === null || entry.effectiveTo >= day)
    );
    if (!row) continue;
    const share = dayShare(day, context);
    kg = addTo(kg, perWorkday(known(row.targetKg), row.period, schedule), share);
    bales = addTo(bales, perWorkday(known(row.targetBales), row.period, schedule), share);
  }
  return { kg, bales };
}

export interface FactoryTarget {
  kg: Target;
  byDay: Map<string, Target>;
  /** Hour → KG for a single day, when the pressing hall has hourly targets. */
  hours: Record<string, number>;
  source: "pressing" | "analytical" | "assumption" | "none";
}

function pressingDay(hours: Record<string, number>, day: string, context: ReportContext): Target {
  let full: Decimal = ZERO;
  let due: Decimal = ZERO;
  for (const [hour, kg] of Object.entries(hours)) {
    full = full.plus(kg);
    if (day < context.today) due = due.plus(kg);
    else if (day === context.today) {
      const minutes = Math.min(Math.max(context.minuteNow - Number(hour) * 60, 0), 60);
      due = due.plus(dec(kg).times(minutes).div(60));
    }
  }
  return { full, due };
}

export async function loadFactoryTarget(
  context: ReportContext,
  stored: readonly StoredTarget[]
): Promise<FactoryTarget> {
  const { extra } = await loadFactoryClock(context.companyId);
  const overrides = (extra.pressingHourlyTargetsByDateKg ?? {}) as Record<string, unknown>;
  const { schedule } = context.config;
  const byDay = new Map<string, Target>();
  const sources = new Set<FactoryTarget["source"]>();
  let hours: Record<string, number> = {};
  for (const day of eachDay(context.from, context.to)) {
    const recurring = pressingWeeklyScheduleForDay(
      extra.pressingHourlyWeeklySchedulesKg,
      extra.pressingHourlyDailySchedulesKg,
      day
    );
    hours = mergePressingHourlyTargets(recurring.hours, overrides[day]);
    if (Object.keys(hours).length > 0) {
      byDay.set(day, pressingDay(hours, day, context));
      sources.add("pressing");
      continue;
    }
    if (!isWorkday(day, schedule)) continue;
    const own = storedTarget({ ...context, from: day, to: day }, stored, "factory", "").kg;
    if (own.full !== null) {
      byDay.set(day, own);
      sources.add("analytical");
    } else if (context.config.targets.dailyKg !== null) {
      byDay.set(day, addTo(NO_TARGET, dec(context.config.targets.dailyKg), dayShare(day, context)));
      sources.add("assumption");
    }
  }
  const targets = [...byDay.values()];
  return {
    kg: { full: sumKnown(targets.map((target) => target.full)), due: sumKnown(targets.map((target) => target.due)) },
    byDay,
    hours,
    source: (["pressing", "analytical", "assumption"] as const).find((source) => sources.has(source)) ?? "none",
  };
}
