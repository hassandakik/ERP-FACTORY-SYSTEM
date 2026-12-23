/** Owner Control Dashboard: production, attendance and stock figures of the period, and the alerts they raise. */
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { INTELLIGENCE_FEATURES, type IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { OwnerAlert, ReportKpi, Severity } from "@shared/factoryIntelligence/report";
import { elapsedMinutes, scheduledMinutes } from "@shared/factoryIntelligence/calendar";
import { db } from "../../db";
import { firstRow } from "../../lib/queryResult";
import { dayForecast } from "./breakEvenModel";
import { type MaterialFacts, startedWorkdays } from "./costFacts";
import { dec, percentOf, ratio, spoken } from "./decimal";
import { type TargetSummary } from "./expectedReport";
import { targetStatus } from "./targetLines";
import { type ProductionFact, type ProductionFacts, totalFact } from "./productionFacts";
import { kpi } from "./reportBuilder";
import { type ReportContext } from "./reportContext";
import { stockCte } from "./stockSql";

export const routeOf = (key: IntelligenceFeatureKey) =>
  INTELLIGENCE_FEATURES.find((feature) => feature.key === key)?.route ?? "";

export interface Extra {
  kpis: ReportKpi[];
  alerts: OwnerAlert[];
}

export function alert(
  context: ReportContext,
  id: string,
  severity: Severity,
  title: string,
  explanation: string,
  href: string
): OwnerAlert {
  return { id, severity, title, explanation, date: context.to, href };
}

type People = { present: string; absent: string; workers: string; machines: string; bales: string; kg: string | null };

export async function loadFloor(context: ReportContext) {
  const row = firstRow<People>(
    await db.execute(sql`
      WITH ${stockCte(context)}
      SELECT (SELECT COUNT(DISTINCT worker_id) FROM factory_attendance WHERE company_id = ${context.companyId}
                AND attendance_date = ${context.to}::date AND status IN ('Present', 'Late', 'Half Day')) AS present,
             (SELECT COUNT(DISTINCT worker_id) FROM factory_attendance WHERE company_id = ${context.companyId}
                AND attendance_date = ${context.to}::date AND status = 'Absent') AS absent,
             (SELECT COUNT(*) FROM factory_workers WHERE company_id = ${context.companyId} AND active) AS workers,
             (SELECT COUNT(DISTINCT machine_id) FROM factory_pressing_confirmations WHERE company_id = ${context.companyId}
                AND voided_at IS NULL AND production_date BETWEEN ${context.from}::date AND ${context.to}::date) AS machines,
             (SELECT COUNT(*) FROM stock) AS bales, (SELECT SUM(kg) FROM stock) AS kg`)
  ) as People;
  return {
    ...row,
    present: Number(row.present),
    absent: Number(row.absent),
    unmarked: Math.max(0, Number(row.workers) - Number(row.present) - Number(row.absent)),
  };
}

/** Scheduled hours that have passed in the period, so a day in progress is not averaged over a whole shift. */
function hoursWorked(context: ReportContext): Decimal {
  const full = scheduledMinutes(context.config.schedule);
  const days = startedWorkdays(context);
  const today = context.to >= context.today && days > 0;
  return dec(full)
    .times(today ? days - 1 : days)
    .plus(today ? elapsedMinutes(context.config.schedule, context.minuteNow) : 0)
    .div(60);
}

export interface Floor {
  facts: ProductionFacts;
  material: MaterialFacts;
  target: TargetSummary;
  rawKg: Decimal;
  floor: Awaited<ReturnType<typeof loadFloor>>;
}

export function coreKpis(context: ReportContext, data: Floor, previous: ProductionFact | null): ReportKpi[] {
  const { facts, material, target, floor, rawKg } = data;
  const total = totalFact(facts);
  const status = targetStatus(target.achievement, context.config.targets);
  const today = context.from === context.today && context.to === context.today;
  const recorded = "recorded" as const;
  return [
    kpi("kg", "Production KG", total.kg, "kg", recorded, "Finished bales of the period.", {
      previous: previous?.kg,
      table: "item",
    }),
    kpi("bales", "Bales produced", dec(total.bales), "bales", recorded, "Finished bales of the period.", {
      previous: previous?.bales,
      table: "item",
    }),
    kpi(
      "introduced",
      "Raw material introduced",
      material.introducedKg,
      "kg",
      recorded,
      "KG of new mix batches; carried-over batches are not counted again.",
      { href: "/factory/raw-materials" }
    ),
    kpi(
      "table",
      "Balance on Table",
      material.closingTableKg,
      "kg",
      recorded,
      "The same figure as the Factory Overview.",
      { href: "/factory/raw-materials" }
    ),
    kpi(
      "target",
      "Production target",
      target.target.kg.full,
      "kg",
      recorded,
      "Whole period, from the pressing targets when they are set."
    ),
    kpi("achievement", "Target achievement", target.achievement, "percent", "estimated", "Actual KG ÷ KG due by now.", {
      tone:
        status === "On target"
          ? "good"
          : status === "Near target"
            ? "warn"
            : status === "Below target"
              ? "bad"
              : undefined,
    }),
    kpi(
      "hourly",
      "Average KG per hour",
      ratio(total.kg, hoursWorked(context)),
      "kg",
      "estimated",
      "KG ÷ scheduled hours that have passed."
    ),
    kpi(
      "forecast",
      "Estimated end of day KG",
      today ? dayForecast(context, total.kg).endOfDayKg : null,
      "kg",
      "estimated",
      "Today at the average pace so far."
    ),
    kpi(
      "yield",
      "Yield",
      percentOf(total.kg, total.kg.plus(material.wasteKg)),
      "percent",
      "estimated",
      "Finished KG ÷ (finished KG + recorded waste)."
    ),
    kpi("waste", "Recorded waste", material.wasteKg, "kg", recorded, "Waste entries of the period."),
    kpi(
      "present",
      "Employees present",
      dec(floor.present),
      "count",
      recorded,
      `Attendance of ${context.to}. ${floor.unmarked} workers are not marked.`
    ),
    kpi("absent", "Employees absent", dec(floor.absent), "count", recorded, `Marked absent on ${context.to}.`, {
      tone: floor.absent > 0 ? "warn" : undefined,
    }),
    kpi(
      "machines",
      "Active pressing machines",
      dec(floor.machines),
      "count",
      recorded,
      "Machines with a confirmed bale in the period."
    ),
    kpi(
      "stock",
      "Finished stock",
      dec(floor.bales),
      "bales",
      recorded,
      `Bales in stock on ${context.to}: ${spoken(dec(floor.kg))} KG.`,
      { href: "/factory/stock-bale-list" }
    ),
    kpi(
      "raw",
      "Remaining raw material",
      rawKg,
      "kg",
      recorded,
      "Received and added, less used and deducted, by date.",
      { href: "/factory/raw-materials" }
    ),
  ];
}

export function coreAlerts(context: ReportContext, data: Floor): OwnerAlert[] {
  const { material, target, facts, rawKg, floor } = data;
  const { alerts, targets } = context.config;
  const total = totalFact(facts);
  const found: OwnerAlert[] = [];
  if (targetStatus(target.achievement, targets) === "Below target")
    found.push(
      alert(
        context,
        "below_target",
        "critical",
        "Production is below target",
        `${spoken(total.kg)} KG made against ${spoken(target.expected)} KG due by now (${spoken(target.achievement, 1)}%).`,
        context.switches["expected-actual"] ? routeOf("expected-actual") : "/factory/production-report"
      )
    );
  const waste = percentOf(material.wasteKg, total.kg.plus(material.wasteKg));
  if (waste?.gt(alerts.wastePercent))
    found.push(
      alert(
        context,
        "waste",
        "warning",
        "Waste is high",
        `${spoken(waste, 1)}% of output was recorded as waste; the limit is ${alerts.wastePercent}%.`,
        "/factory/intelligence/production-hub"
      )
    );
  if (rawKg.lt(0))
    found.push(
      alert(
        context,
        "negative_raw",
        "critical",
        "Raw material stock is negative",
        `${spoken(rawKg.abs())} KG more were used than received. A receipt is missing or a mix batch is wrong.`,
        context.switches["balance-control"] ? routeOf("balance-control") : "/factory/raw-materials"
      )
    );
  else if (alerts.lowRawKg !== null && rawKg.lt(alerts.lowRawKg))
    found.push(
      alert(
        context,
        "low_raw",
        "warning",
        "Raw material is low",
        `${spoken(rawKg)} KG remain; the limit is ${spoken(alerts.lowRawKg)} KG.`,
        "/factory/raw-materials"
      )
    );
  if (floor.present + floor.absent === 0 && total.bales > 0)
    found.push(
      alert(
        context,
        "no_attendance",
        "info",
        "Attendance is not entered",
        `Bales were produced but nobody is marked present on ${context.to}.`,
        "/factory/payroll-hub"
      )
    );
  const untimed = facts.hour.find((hour) => !/^\d+$/.test(hour.key));
  if (untimed)
    found.push(
      alert(
        context,
        "no_time",
        "info",
        "Production time is missing",
        `${spoken(untimed.bales)} bales have no production time on their day, so hourly figures are incomplete.`,
        "/factory/bales-hub"
      )
    );
  if (context.selling && total.unpricedBales > 0)
    found.push(
      alert(
        context,
        "missing_prices",
        "warning",
        "Selling prices are missing",
        `${spoken(total.unpricedBales)} produced bales have no price, so their value is unknown.`,
        "/factory/price-list"
      )
    );
  if (context.costs && total.uncostedBales > 0)
    found.push(
      alert(
        context,
        "missing_costs",
        "warning",
        "Cost information is missing",
        `${spoken(total.uncostedBales)} produced bales have no recorded cost.`,
        "/factory/raw-materials"
      )
    );
  return found;
}
