/** What one intelligence report is asked for: company, period in factory time, assumptions and what the reader may see. */
import type { Request } from "express";
import { and, eq, isNull, sql } from "drizzle-orm";
import { factoryBales, factorySettings } from "@shared/schema";
import type { IntelligenceConfig } from "@shared/factoryIntelligence/config";
import type { IntelligenceSwitches } from "@shared/factoryIntelligence/features";
import {
  addDays,
  comparisonPeriod,
  daysBetween,
  elapsedMinutes,
  formatMinute,
  isWorkday,
  monthStart,
  scheduledMinutes,
} from "@shared/factoryIntelligence/calendar";
import type { ReportWarning } from "@shared/factoryIntelligence/report";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { db } from "../../db";
import { settingsTimezone, wallTimeParts } from "../factory/pressingShiftTime";

interface Remembered {
  value: unknown;
  warnings: ReportContext["warnings"];
}

export interface ReportContext {
  companyId: number;
  userId: string;
  from: string;
  to: string;
  allTime: boolean;
  /** Factory-local today and minute of the day. */
  today: string;
  minuteNow: number;
  timezone: string;
  /** Set on a comparison with a day in progress: the last day counts only what was recorded by this minute. */
  cutoffMinute?: number;
  /** Charge a day in progress its full day of pay and expenses, as break-even must. */
  wholeDay?: boolean;
  config: IntelligenceConfig;
  switches: IntelligenceSwitches;
  costs: boolean;
  selling: boolean;
  warnings: Map<string, ReportWarning>;
  /** Totals already added up for this request; shared by its comparison periods. */
  memo: Map<string, Promise<Remembered>>;
  /** Who is asking: other companies are read only with this person's own access there. */
  reader: { role: string; session: Request["session"] };
}

export function warn(
  context: Pick<ReportContext, "warnings">,
  code: string,
  message: string,
  severity: ReportWarning["severity"] = "warning"
) {
  context.warnings.set(code, { code, severity, message });
}

/**
 * Adds up the same totals once per request, however many figures of the report use them. Warnings raised
 * while loading are repeated to every caller.
 */
export async function once<T>(
  context: ReportContext,
  name: string,
  load: (inner: ReportContext) => Promise<T>
): Promise<T> {
  const key = JSON.stringify([
    name,
    context.from,
    context.to,
    context.allTime,
    context.config,
    context.cutoffMinute,
    context.wholeDay,
  ]);
  let entry = context.memo.get(key);
  if (!entry) {
    const warnings: ReportContext["warnings"] = new Map();
    entry = load({ ...context, warnings }).then((value) => ({ value, warnings }));
    context.memo.set(key, entry);
  }
  const { value, warnings } = await entry;
  for (const [code, warning] of warnings) context.warnings.set(code, warning);
  return value as T;
}

/** The same report for another period; warnings of a comparison period are not repeated to the reader. */
export function withPeriod(context: ReportContext, from: string, to: string): ReportContext {
  return { ...context, from, to, allTime: false, cutoffMinute: undefined, warnings: new Map() };
}

export function previousContext(context: ReportContext): ReportContext {
  const previous = comparisonPeriod(context.from, context.to, context.config.schedule);
  const running = context.to === context.today;
  return {
    ...withPeriod(context, previous.from, previous.to),
    ...(running ? { cutoffMinute: context.minuteNow } : {}),
  };
}

const DAY_NAME = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
export const dayName = (day: string) => DAY_NAME.format(new Date(`${day}T12:00:00Z`));

/** Today, with working hours still to go. */
export function dayInProgress({
  to,
  today,
  minuteNow,
  config,
}: Pick<ReportContext, "to" | "today" | "minuteNow" | "config">) {
  return to === today && elapsedMinutes(config.schedule, minuteNow) < scheduledMinutes(config.schedule);
}

/** How the comparison is named on the page: "Yesterday by 14:05", "Same days last week". */
export function comparisonName(
  context: Pick<ReportContext, "from" | "to" | "today" | "minuteNow" | "config">,
  previous: { from: string; to: string }
): string {
  const by = dayInProgress(context) ? ` by ${formatMinute(context.minuteNow)}` : "";
  if (context.from === context.to)
    return `${previous.to === addDays(context.today, -1) ? "Yesterday" : dayName(previous.to)}${by}`;
  if (daysBetween(previous.from, context.from) === 7) return `Same days a week earlier${by}`;
  if (context.from === monthStart(context.from) && previous.from === monthStart(previous.from)) {
    const year = context.from.endsWith("-01-01") && previous.from.endsWith("-01-01");
    return `Same days a ${year ? "year" : "month"} earlier${by}`;
  }
  return `Same number of days before${by}`;
}

/** The day of the period that counts only in part, and the share of its working time that has passed. */
export function partialDay(
  context: Pick<ReportContext, "from" | "to" | "today" | "minuteNow" | "cutoffMinute" | "wholeDay" | "config">
): { day: string; share: number } | null {
  const { schedule } = context.config;
  if (context.wholeDay) return null;
  const share = (minute: number) => elapsedMinutes(schedule, minute) / scheduledMinutes(schedule);
  if (context.cutoffMinute !== undefined)
    return isWorkday(context.to, schedule) ? { day: context.to, share: share(context.cutoffMinute) } : null;
  const { today } = context;
  if (today < context.from || today > context.to || !isWorkday(today, schedule)) return null;
  return { day: today, share: share(context.minuteNow) };
}

/** The factory's own timezone when one is configured, otherwise the pressing hall's (Asia/Beirut). */
export async function loadFactoryClock(companyId: number, now = new Date()) {
  const [row] = await db
    .select({ extra: factorySettings.extraSettings })
    .from(factorySettings)
    .where(eq(factorySettings.companyId, companyId))
    .limit(1);
  const extra = (row?.extra ?? {}) as Record<string, unknown>;
  const configured = extra.pressingTimezone ?? extra.companyTimezone ?? extra.timezone;
  const timezone = configured ? settingsTimezone(extra) : PRESSING_TIME_ZONE;
  const clock = wallTimeParts(now, timezone);
  return { extra, timezone, today: clock.date, minuteNow: clock.minute };
}

/** First production day on record, for "All time". */
export async function firstProductionDay(companyId: number): Promise<string | null> {
  const [row] = await db
    .select({
      day: sql<string | null>`MIN(COALESCE(${factoryBales.stockEntryDate}, ${factoryBales.createdAt}::date))::text`,
    })
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), isNull(factoryBales.deletedAt)));
  return row?.day ?? null;
}
