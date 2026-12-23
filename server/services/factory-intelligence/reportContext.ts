/** What one intelligence report is asked for: company, period in factory time, assumptions and what the reader may see. */
import type { Request } from "express";
import { and, eq, isNull, sql } from "drizzle-orm";
import { factoryBales, factorySettings } from "@shared/schema";
import type { IntelligenceConfig } from "@shared/factoryIntelligence/config";
import type { IntelligenceSwitches } from "@shared/factoryIntelligence/features";
import { previousPeriod } from "@shared/factoryIntelligence/calendar";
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
  const key = JSON.stringify([name, context.from, context.to, context.allTime, context.config]);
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
  return { ...context, from, to, allTime: false, warnings: new Map() };
}

export function previousContext(context: ReportContext): ReportContext {
  const previous = previousPeriod(context.from, context.to);
  return withPeriod(context, previous.from, previous.to);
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
