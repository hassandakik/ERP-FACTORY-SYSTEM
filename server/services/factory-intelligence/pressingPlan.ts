/**
 * The pressing hall against its own hourly targets. Only bales confirmed at a press count here: much of
 * the output never passes a press, so these targets say nothing about the whole factory.
 */
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { eachDay, formatMinute } from "@shared/factoryIntelligence/calendar";
import type { ReportKpi, ReportRow, ReportTable } from "@shared/factoryIntelligence/report";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { pressingWeeklyScheduleForDay } from "../../routes/factory/pressing-report/pressingDailySchedule";
import { mergePressingHourlyTargets } from "../../routes/factory/pressing-report/pressingHourlyTargetRules";
import { type Amount, dec, minus, percentOf, ratio, ZERO } from "./decimal";
import { cell, col, kpi } from "./reportBuilder";
import { loadFactoryClock, once, type ReportContext } from "./reportContext";
import { statusTone, targetStatus } from "./targetPlan";

interface PressingLine {
  key: string;
  kg: Decimal;
  bales: number;
  full: Decimal;
  due: Decimal;
}
export interface PressingPlan {
  hours: PressingLine[];
  days: PressingLine[];
  total: PressingLine;
}

const emptyLine = (key: string): PressingLine => ({ key, kg: ZERO, bales: 0, full: ZERO, due: ZERO });

function add(lines: Map<string, PressingLine>, key: string, part: Partial<Omit<PressingLine, "key">>) {
  const line = lines.get(key) ?? emptyLine(key);
  lines.set(key, {
    key,
    kg: line.kg.plus(part.kg ?? 0),
    bales: line.bales + (part.bales ?? 0),
    full: line.full.plus(part.full ?? 0),
    due: line.due.plus(part.due ?? 0),
  });
}

/** Null when the hall has no target in the period. */
export const loadPressingPlan = (context: ReportContext): Promise<PressingPlan | null> =>
  once(context, "PressingPlan", readPressingPlan);

/** How much of one clock hour has passed. */
function minutesPassed({ today, minuteNow }: ReportContext, day: string, hour: number): number {
  if (day !== today) return day < today ? 60 : 0;
  return Math.min(Math.max(minuteNow - hour * 60, 0), 60);
}

async function loadPressed(context: ReportContext) {
  return resultRows<{ day: string; hour: string; kg: string; bales: string }>(
    await db.execute(sql`
      SELECT day::date::text AS day, EXTRACT(HOUR FROM day)::int::text AS hour, SUM(kg) AS kg, COUNT(*) AS bales
        FROM (SELECT c.confirmed_at AT TIME ZONE ${PRESSING_TIME_ZONE} AS day, c.weight_kg AS kg
                FROM factory_pressing_confirmations c WHERE c.company_id = ${context.companyId} AND c.voided_at IS NULL) c
       WHERE day >= ${context.from}::date AND day < ${context.to}::date + 1 GROUP BY 1, 2`)
  );
}

async function readPressingPlan(context: ReportContext): Promise<PressingPlan | null> {
  const { extra } = await loadFactoryClock(context.companyId);
  const overrides = (extra.pressingHourlyTargetsByDateKg ?? {}) as Record<string, unknown>;
  const hours = new Map<string, PressingLine>();
  const days = new Map<string, PressingLine>();
  for (const day of eachDay(context.from, context.to)) {
    const { hours: recurring } = pressingWeeklyScheduleForDay(
      extra.pressingHourlyWeeklySchedulesKg,
      extra.pressingHourlyDailySchedulesKg,
      day
    );
    for (const [hour, kg] of Object.entries(mergePressingHourlyTargets(recurring, overrides[day]))) {
      if (Number(kg) <= 0) continue;
      const target = {
        full: dec(kg),
        due: dec(kg)
          .times(minutesPassed(context, day, Number(hour)))
          .div(60),
      };
      add(hours, hour, target);
      add(days, day, target);
    }
  }
  if (days.size === 0) return null;
  const pressed = await loadPressed(context);
  for (const row of pressed) {
    const made = { kg: dec(row.kg), bales: Number(row.bales) };
    add(hours, row.hour, made);
    add(days, row.day, made);
  }
  const all = new Map<string, PressingLine>();
  for (const day of days.values()) add(all, "total", day);
  return {
    hours: [...hours.values()].sort((a, b) => Number(a.key) - Number(b.key)),
    days: [...days.values()].sort((a, b) => a.key.localeCompare(b.key)),
    total: all.get("total") ?? emptyLine("total"),
  };
}

const achievementOf = (line: PressingLine): Amount => percentOf(line.kg, line.due);

export function pressingKpis(context: ReportContext, plan: PressingPlan | null, href?: string): ReportKpi[] {
  if (!plan) return [];
  const { total } = plan;
  const achievement = achievementOf(total);
  const link = href ? { href } : { table: "pressing" };
  return [
    kpi("pressing", "Pressing hall target", achievement, {
      kind: "percent",
      source: "recorded",
      note: "KG confirmed at the presses ÷ the pressing KG due by now. Bales that skip the press are not part of it.",
      tone: statusTone(targetStatus(achievement, context.config.targets)),
      ...link,
    }),
    kpi("pressed_kg", "Pressed KG", total.kg, {
      kind: "kg",
      source: "recorded",
      note: "Weight confirmed at the presses in the period.",
      ...link,
    }),
  ];
}

export function pressingTable(context: ReportContext, plan: PressingPlan): ReportTable {
  const single = context.from === context.to;
  const row = (line: PressingLine): ReportRow => ({
    key: line.key,
    label: single ? formatMinute(Number(line.key) * 60) : line.key,
    target: cell(line.full, "kg"),
    due: cell(line.due, "kg"),
    kg: cell(line.kg, "kg"),
    bales: line.bales,
    difference: cell(minus(line.kg, line.due), "kg"),
    achievement: cell(achievementOf(line), "percent"),
    average: cell(ratio(line.kg, dec(line.bales)), "kg"),
    status: targetStatus(achievementOf(line), context.config.targets),
  });
  return {
    id: "pressing",
    title: "Pressing hall",
    note: "Bales confirmed at the presses against the hourly pressing targets. Other bales are not part of this.",
    columns: [
      col("label", single ? "Hour" : "Date"),
      col("target", "Target KG", "kg"),
      col("due", "Expected KG by now", "kg", { optional: single === false && context.to < context.today }),
      col("kg", "Pressed KG", "kg"),
      col("bales", "Pressed bales", "bales"),
      col("difference", "Difference KG", "kg"),
      col("achievement", "Achievement %", "percent"),
      col("average", "KG per bale", "kg", { optional: true }),
      col("status", "Status"),
    ],
    rows: (single ? plan.hours : plan.days).map(row),
  };
}
