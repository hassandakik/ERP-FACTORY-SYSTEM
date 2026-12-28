/** Owner Control Dashboard: production, attendance and stock figures of the period, and the alerts they raise. */
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { INTELLIGENCE_FEATURES, type IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { OwnerAlert, ReportKpi } from "@shared/factoryIntelligence/report";
import { scheduledMinutes } from "@shared/factoryIntelligence/calendar";
import { db } from "../../db";
import { firstRow } from "../../lib/queryResult";
import { dayForecast } from "./breakEvenModel";
import { type MaterialFacts, startedWorkdays } from "./costFacts";
import { dec, percentOf, ratio, spoken } from "./decimal";
import { SOURCE_NOTE, type TargetSummary } from "./expectedReport";
import { pressingKpis, type PressingPlan } from "./pressingPlan";
import { statusTone, targetStatus } from "./targetPlan";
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

export function alert(context: ReportContext, parts: Omit<OwnerAlert, "date">): OwnerAlert {
  return { ...parts, date: context.to };
}

type People = { present: string; absent: string; unmarked: string; machines: string; bales: string; kg: string | null };

export async function loadFloor(context: ReportContext) {
  const row = firstRow<People>(
    await db.execute(sql`
      WITH ${stockCte(context)}
      SELECT (SELECT COUNT(DISTINCT worker_id) FROM factory_attendance WHERE company_id = ${context.companyId}
                AND attendance_date = ${context.to}::date AND status IN ('Present', 'Late', 'Half Day')) AS present,
             (SELECT COUNT(DISTINCT worker_id) FROM factory_attendance WHERE company_id = ${context.companyId}
                AND attendance_date = ${context.to}::date AND status = 'Absent') AS absent,
             (SELECT COUNT(*) FROM factory_workers w WHERE w.company_id = ${context.companyId} AND w.active
                AND NOT EXISTS (SELECT 1 FROM factory_attendance a WHERE a.company_id=w.company_id
                   AND a.worker_id=w.id AND a.attendance_date=${context.to}::date AND a.status IS NOT NULL)) AS unmarked,
             (SELECT COUNT(DISTINCT machine_id) FROM factory_pressing_confirmations WHERE company_id = ${context.companyId}
                AND voided_at IS NULL AND production_date BETWEEN ${context.from}::date AND ${context.to}::date) AS machines,
             (SELECT COUNT(*) FROM stock) AS bales, (SELECT SUM(kg) FROM stock) AS kg`)
  ) as People;
  return {
    ...row,
    present: Number(row.present),
    absent: Number(row.absent),
    unmarked: Number(row.unmarked),
  };
}

/** Scheduled hours that have passed in the period, so a day in progress is not averaged over a whole shift. */
function hoursWorked(context: ReportContext): Decimal {
  return dec(scheduledMinutes(context.config.schedule)).times(startedWorkdays(context)).div(60);
}

export interface Floor {
  facts: ProductionFacts;
  material: MaterialFacts;
  target: TargetSummary;
  pressing: PressingPlan | null;
  rawKg: Decimal;
  floor: Awaited<ReturnType<typeof loadFloor>>;
}

function productionKpis(context: ReportContext, data: Floor, previous: ProductionFact | null): ReportKpi[] {
  const { facts, material, target } = data;
  const total = totalFact(facts);
  const status = targetStatus(target.achievement, context.config.targets);
  const today = context.from === context.today && context.to === context.today;
  const recorded = "recorded" as const;
  return [
    kpi("kg", "Production KG", total.kg, {
      kind: "kg",
      source: recorded,
      note: "Finished bales of the period.",
      previous: previous?.kg,
      table: "item",
    }),
    kpi("bales", "Bales produced", dec(total.bales), {
      kind: "bales",
      source: recorded,
      note: "Finished bales of the period.",
      previous: previous?.bales,
      table: "item",
    }),
    kpi("introduced", "Raw material introduced", material.introducedKg, {
      kind: "kg",
      source: recorded,
      note: "KG of new mix batches; carried-over batches are not counted again.",
      href: "/factory/raw-materials",
    }),
    kpi("table", "Balance on Table", material.closingTableKg, {
      kind: "kg",
      source: recorded,
      note: "The same figure as the Factory Overview.",
      href: "/factory/raw-materials",
    }),
    kpi("target", "Production target", target.target.kg.full, {
      kind: "kg",
      source: target.target.source === "typical" ? "estimated" : recorded,
      note: SOURCE_NOTE[target.target.source],
    }),
    kpi("achievement", "Target achievement", target.achievement, {
      kind: "percent",
      source: "estimated",
      note: "Actual KG ÷ KG due by now.",
      tone: statusTone(status),
    }),
    ...pressingKpis(context, data.pressing, "/factory/production-report"),
    kpi("hourly", "Average KG per hour", ratio(total.kg, hoursWorked(context)), {
      kind: "kg",
      source: "estimated",
      note: "KG ÷ scheduled hours that have passed.",
    }),
    kpi("forecast", "Estimated end of day KG", today ? dayForecast(context, total.kg).endOfDayKg : null, {
      kind: "kg",
      source: "estimated",
      note: "Today at the average pace so far.",
    }),
    // Without a waste entry the formula always gives 100%, which would only hide that nobody records waste.
    ...(material.wasteKg.isZero()
      ? []
      : [
          kpi("yield", "Yield", percentOf(total.kg, total.kg.plus(material.wasteKg)), {
            kind: "percent",
            source: "estimated",
            note: "Finished KG ÷ (finished KG + recorded waste).",
          }),
        ]),
    kpi("waste", "Recorded waste", material.wasteKg.isZero() ? null : material.wasteKg, {
      kind: "kg",
      source: recorded,
      note: "Waste entries of the period. Yield is shown once waste is recorded.",
    }),
  ];
}

function floorKpis(context: ReportContext, { floor, rawKg }: Floor): ReportKpi[] {
  const recorded = "recorded" as const;
  return [
    kpi("present", "Employees present", dec(floor.present), {
      kind: "count",
      source: recorded,
      note: `Attendance of ${context.to}. ${floor.unmarked} workers are not marked.`,
    }),
    kpi("absent", "Employees absent", dec(floor.absent), {
      kind: "count",
      source: recorded,
      note: `Marked absent on ${context.to}.`,
      tone: floor.absent > 0 ? "warn" : undefined,
    }),
    kpi("machines", "Active pressing machines", dec(floor.machines), {
      kind: "count",
      source: recorded,
      note: "Machines with a confirmed bale in the period.",
    }),
    kpi("stock", "Finished stock", dec(floor.bales), {
      kind: "bales",
      source: recorded,
      note: `Bales in stock on ${context.to}: ${spoken(dec(floor.kg))} KG.`,
      href: "/factory/stock-bale-list",
    }),
    kpi("raw", "Remaining raw material", rawKg, {
      kind: "kg",
      source: recorded,
      note: "Received and added, less used and deducted, by date.",
      href: "/factory/raw-materials",
    }),
  ];
}

export const coreKpis = (context: ReportContext, data: Floor, previous: ProductionFact | null): ReportKpi[] => [
  ...productionKpis(context, data, previous),
  ...floorKpis(context, data),
];

function outputAlerts(context: ReportContext, { material, target, facts }: Floor): OwnerAlert[] {
  const { alerts, targets } = context.config;
  const total = totalFact(facts);
  const found: OwnerAlert[] = [];
  const usual = target.target.source === "typical";
  if (targetStatus(target.achievement, targets) === "Below target")
    found.push(
      alert(context, {
        id: "below_target",
        severity: usual ? "warning" : "critical",
        title: usual ? "Production is behind a typical day" : "Production is below target",
        explanation: `${spoken(total.kg)} KG made against ${spoken(target.expected)} KG due by now (${spoken(target.achievement, 1)}%).`,
        href: context.switches["expected-actual"] ? routeOf("expected-actual") : "/factory/production-report",
      })
    );
  const waste = percentOf(material.wasteKg, total.kg.plus(material.wasteKg));
  if (waste?.gt(alerts.wastePercent))
    found.push(
      alert(context, {
        id: "waste",
        severity: "warning",
        title: "Waste is high",
        explanation: `${spoken(waste, 1)}% of output was recorded as waste; the limit is ${alerts.wastePercent}%.`,
        href: "/factory/intelligence/production-hub",
      })
    );
  return found;
}

function rawMaterialAlerts(context: ReportContext, { rawKg }: Floor): OwnerAlert[] {
  const { lowRawKg } = context.config.alerts;
  const found: OwnerAlert[] = [];
  if (rawKg.lt(0))
    found.push(
      alert(context, {
        id: "negative_raw",
        severity: "critical",
        title: "Raw material stock is negative",
        explanation: `${spoken(rawKg.abs())} KG more were used than received. A receipt is missing or a mix batch is wrong.`,
        href: context.switches["balance-control"] ? routeOf("balance-control") : "/factory/raw-materials",
      })
    );
  else if (lowRawKg !== null && rawKg.lt(lowRawKg))
    found.push(
      alert(context, {
        id: "low_raw",
        severity: "warning",
        title: "Raw material is low",
        explanation: `${spoken(rawKg)} KG remain; the limit is ${spoken(lowRawKg)} KG.`,
        href: "/factory/raw-materials",
      })
    );
  return found;
}

/** Information that is missing, so a figure on the page is incomplete. */
function missingAlerts(context: ReportContext, { facts, floor }: Floor): OwnerAlert[] {
  const total = totalFact(facts);
  const found: OwnerAlert[] = [];
  if (floor.present + floor.absent === 0 && total.bales > 0)
    found.push(
      alert(context, {
        id: "no_attendance",
        severity: "info",
        title: "Attendance is not entered",
        explanation: `Bales were produced but nobody is marked present on ${context.to}.`,
        href: "/factory/payroll-hub",
      })
    );
  const untimed = facts.hour.find((hour) => !/^\d+$/.test(hour.key));
  if (untimed)
    found.push(
      alert(context, {
        id: "no_time",
        severity: "info",
        title: "Production time is missing",
        explanation: `${spoken(untimed.bales)} bales have no production time on their day, so hourly figures are incomplete.`,
        href: "/factory/bales-hub",
      })
    );
  if (context.selling && total.unpricedBales > 0)
    found.push(
      alert(context, {
        id: "missing_prices",
        severity: "warning",
        title: "Selling prices are missing",
        explanation: `${spoken(total.unpricedBales)} produced bales have no price, so their value is unknown.`,
        href: "/factory/price-list",
      })
    );
  if (context.costs && total.uncostedBales > 0)
    found.push(
      alert(context, {
        id: "missing_costs",
        severity: "warning",
        title: "Cost information is missing",
        explanation: `${spoken(total.uncostedBales)} produced bales have no recorded cost.`,
        href: "/factory/raw-materials",
      })
    );
  return found;
}

export const coreAlerts = (context: ReportContext, data: Floor): OwnerAlert[] => [
  ...outputAlerts(context, data),
  ...rawMaterialAlerts(context, data),
  ...missingAlerts(context, data),
];
