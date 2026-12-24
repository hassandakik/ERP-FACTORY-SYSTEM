/**
 * Targets for a period. Analytical targets live in their own table and never change the pressing or worker
 * targets; without any, a typical day of the factory's own history is what a day is measured against.
 */
import type Decimal from "decimal.js";
import { and, desc, eq, isNull, lte, or, gte } from "drizzle-orm";
import { factoryIntelligenceTargets } from "@shared/schema";
import {
  addDays,
  eachDay,
  elapsedMinutes,
  isWorkday,
  scheduledMinutes,
  weekdayOf,
} from "@shared/factoryIntelligence/calendar";
import type { IntelligenceConfig } from "@shared/factoryIntelligence/config";
import { db } from "../../db";
import { loadDailyKg } from "./productionFacts";
import { type Amount, dec, known, sumKnown, ZERO } from "./decimal";
import { type ReportContext } from "./reportContext";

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

export type TargetSource = "analytical" | "assumption" | "typical" | "none";
export interface FactoryTarget {
  kg: Target;
  byDay: Map<string, Target>;
  /** Hour → KG of a single day: its target spread evenly over the working hours. */
  hours: Record<string, number>;
  source: TargetSource;
}

export type TargetStatus = "On target" | "Near target" | "Below target" | "No target";

export function targetStatus(achievement: Amount, config: ReportContext["config"]["targets"]): TargetStatus {
  if (achievement === null) return "No target";
  if (achievement.gte(config.onTargetPercent)) return "On target";
  return achievement.gte(config.nearTargetPercent) ? "Near target" : "Below target";
}

const TONES = { "On target": "good", "Near target": "warn", "Below target": "bad", "No target": undefined } as const;
export const statusTone = (status: TargetStatus) => TONES[status];

const middle = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};

/**
 * What the factory usually makes on each weekday: the middle of the recent days, so one very good or very
 * bad day does not move it. A weekday without history uses the middle of all of them.
 */
export async function loadTypicalDay(context: ReportContext): Promise<(day: string) => Amount> {
  const { companyId, config } = context;
  const end = addDays(context.from > context.today ? context.today : context.from, -1);
  const daily = await loadDailyKg(companyId, addDays(end, 1 - config.targets.historyDays), end);
  const rows = daily.filter((row) => isWorkday(row.day, config.schedule));
  if (rows.length === 0) return () => null;
  const usual = middle(rows.map((row) => Number(row.kg)));
  const weekdays = new Map<number, number[]>();
  for (const { day, kg } of rows) weekdays.set(weekdayOf(day), [...(weekdays.get(weekdayOf(day)) ?? []), Number(kg)]);
  return (day) => {
    const same = weekdays.get(weekdayOf(day)) ?? [];
    return dec(same.length >= 2 ? middle(same) : usual);
  };
}

/** The day's KG by clock hour, in proportion to the working minutes in each hour. */
export function spreadOverHours(kg: Amount, schedule: Schedule): Record<string, number> {
  if (kg === null) return {};
  const { startMinute, endMinute } = schedule;
  const hours: Record<string, number> = {};
  for (let hour = Math.floor(startMinute / 60); hour * 60 < endMinute; hour += 1) {
    const minutes = Math.min(endMinute, (hour + 1) * 60) - Math.max(startMinute, hour * 60);
    hours[String(hour)] = kg
      .times(minutes)
      .div(endMinute - startMinute)
      .toDecimalPlaces(3)
      .toNumber();
  }
  return hours;
}

/**
 * The whole factory's target: a target saved for it, then the daily KG of the settings, then a typical
 * day. The pressing hall's hourly targets cover only the presses and are compared on their own.
 */
export async function loadFactoryTarget(
  context: ReportContext,
  stored: readonly StoredTarget[]
): Promise<FactoryTarget> {
  const { schedule, targets: settings } = context.config;
  const byDay = new Map<string, Target>();
  const sources = new Set<TargetSource>();
  let typical: Awaited<ReturnType<typeof loadTypicalDay>> | undefined;
  for (const day of eachDay(context.from, context.to)) {
    if (!isWorkday(day, schedule)) continue;
    const own = storedTarget({ ...context, from: day, to: day }, stored, "factory", "").kg;
    if (own.full !== null) {
      byDay.set(day, own);
      sources.add("analytical");
      continue;
    }
    typical ??= await loadTypicalDay(context);
    const usual = settings.dailyKg === null ? typical(day) : dec(settings.dailyKg);
    if (usual === null) continue;
    byDay.set(day, addTo(NO_TARGET, usual, dayShare(day, context)));
    sources.add(settings.dailyKg === null ? "typical" : "assumption");
  }
  const targets = [...byDay.values()];
  return {
    kg: { full: sumKnown(targets.map((target) => target.full)), due: sumKnown(targets.map((target) => target.due)) },
    byDay,
    hours: context.from === context.to ? spreadOverHours(byDay.get(context.from)?.full ?? null, schedule) : {},
    source: (["analytical", "assumption", "typical"] as const).find((source) => sources.has(source)) ?? "none",
  };
}
