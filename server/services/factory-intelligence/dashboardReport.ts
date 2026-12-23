/** Owner Control Dashboard: live production plus the headline figures of the other features that are ON. */
import { type IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import { addDays, formatMinute } from "@shared/factoryIntelligence/calendar";
import type { OwnerDashboardReport, ReportChart, ReportRow, Severity } from "@shared/factoryIntelligence/report";
import { loadMaterialFacts } from "./costFacts";
import { dec } from "./decimal";
import { loadTargetSummary } from "./expectedReport";
import {
  loadDailyKg,
  loadProductionFacts,
  type ProductionFact,
  type ProductionFacts,
  totalFact,
} from "./productionFacts";
import { productionHeadline } from "./headlines";
import { loadPressingPlan } from "./pressingPlan";
import { TREND_DAYS } from "./profitReport";
import { report, cell, col, rankChart } from "./reportBuilder";
import { loadRawFlow } from "./reconciliationFlows";
import { comparisonName, previousContext, type ReportContext } from "./reportContext";
import { coreAlerts, coreKpis, type Extra, loadFloor, type Floor } from "./dashboardFloor";
import { profitExtra, breakEvenExtra, laborExtra, agingExtra, deadExtra, reconciliationExtra } from "./dashboardExtras";

const LIVE: { id: "category" | "item" | "machine" | "worker" | "department"; title: string }[] = [
  { id: "category", title: "Production by category" },
  { id: "item", title: "Production by item" },
  { id: "machine", title: "Production by pressing machine" },
  { id: "worker", title: "Production by worker" },
  { id: "department", title: "Production by department" },
];

function mergeRows(now: ProductionFact[], before: ProductionFact[], target: Record<string, number> = {}): ReportRow[] {
  const past = new Map(before.map((fact) => [fact.key, fact]));
  const keys = [...new Set([...now.map((fact) => fact.key), ...past.keys(), ...Object.keys(target)])];
  const current = new Map(now.map((fact) => [fact.key, fact]));
  return keys.map((key) => ({
    key,
    label: current.get(key)?.label ?? past.get(key)?.label ?? key,
    kg: cell(current.get(key)?.kg ?? dec(0), "kg"),
    bales: current.get(key)?.bales ?? 0,
    previous: cell(past.get(key)?.kg ?? dec(0), "kg"),
    ...(target[key] === undefined ? {} : { target: target[key] }),
  }));
}

function liveCharts(
  context: ReportContext,
  data: Floor,
  previous: ProductionFacts,
  names: { previous: string },
  recent: ReportRow[]
): ReportChart[] {
  const single = context.from === context.to;
  const comparison = { key: "previous", label: names.previous };
  const hours = mergeRows(data.facts.hour, previous.hour, single ? data.target.target.hours : {})
    .filter((row) => /^\d+$/.test(String(row.key)))
    .sort((a, b) => Number(a.key) - Number(b.key))
    .map((row) => ({ ...row, label: formatMinute(Number(row.key) * 60) }));
  return [
    {
      id: "hour",
      title: "Production by hour",
      type: "bar",
      kind: "kg",
      labelKey: "label",
      series: [
        { key: "kg", label: "KG" },
        comparison,
        ...(hours.some((row) => "target" in row) ? [{ key: "target", label: "Target" }] : []),
      ],
      rows: hours,
    },
    {
      id: "day",
      title: single ? `Production, last ${TREND_DAYS} days` : "Production by day",
      type: single ? "bar" : "line",
      kind: "kg",
      labelKey: "label",
      series: [{ key: "kg", label: "KG" }],
      rows: single
        ? recent
        : data.facts.day.map((day): ReportRow => ({ key: day.key, label: day.key, kg: cell(day.kg, "kg") })),
    },
    ...LIVE.map(({ id, title }) => rankChart(id, title, "kg", "kg", mergeRows(data.facts[id], previous[id]))),
  ];
}

type Loader = { feature: IntelligenceFeatureKey; shown?: boolean; load: () => Promise<Extra> };

/** One after the other. While a switch is OFF nothing of its feature is even calculated. */
async function loadLane(context: ReportContext, loaders: Loader[]): Promise<Extra[]> {
  const found: Extra[] = [];
  for (const { feature, shown = true, load } of loaders)
    if (shown && context.switches[feature]) found.push(await load());
  return found;
}

async function loadExtras(context: ReportContext, facts: ProductionFacts): Promise<Extra[]> {
  const money = context.costs && context.selling;
  // Two lanes keep the page quick without taking many database connections at once.
  const lanes = await Promise.all([
    loadLane(context, [
      { feature: "live-profit", shown: money, load: () => profitExtra(context) },
      { feature: "break-even", shown: money, load: () => breakEvenExtra(context) },
      { feature: "labor-cost", shown: context.costs, load: () => laborExtra(context, totalFact(facts).kg) },
      { feature: "stock-aging", load: () => agingExtra(context) },
      { feature: "dead-stock", load: () => deadExtra(context) },
    ]),
    loadLane(context, [{ feature: "balance-control", load: () => reconciliationExtra(context) }]),
  ]);
  return lanes.flat();
}

export async function dashboardReport(context: ReportContext): Promise<OwnerDashboardReport> {
  const before = previousContext(context);
  const [facts, previous] = await Promise.all([loadProductionFacts(context), loadProductionFacts(before)]);
  const [material, floor] = await Promise.all([loadMaterialFacts(context), loadFloor(context)]);
  const [target, raw] = await Promise.all([loadTargetSummary(context, totalFact(facts).kg), loadRawFlow(context)]);
  const rawKg =
    raw.storedKg ??
    raw.openingKg.plus(raw.receivedKg).plus(raw.returnsKg).minus(raw.introducedKg).minus(raw.otherOutKg);
  const [pressing, recent] = await Promise.all([
    loadPressingPlan(context),
    context.from === context.to ? loadDailyKg(context.companyId, addDays(context.to, 1 - TREND_DAYS), context.to) : [],
  ]);
  const data: Floor = { facts, material, target, floor, rawKg, pressing };
  const extras = await loadExtras(context, facts);
  const rank: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
  // The alerts already say what is missing, with a link.
  context.warnings.clear();
  return {
    ...report(context, "owner-dashboard", {
      previous: context.allTime ? undefined : before,
      headline: productionHeadline(
        context,
        totalFact(facts),
        target.target,
        context.allTime ? undefined : { kg: totalFact(previous).kg, period: before }
      ),
      kpis: [
        ...coreKpis(context, data, context.allTime ? null : totalFact(previous)),
        ...extras.flatMap((extra) => extra.kpis),
      ],
      charts: liveCharts(
        context,
        data,
        previous,
        { previous: comparisonName(context, before) },
        recent.map(({ day, kg }) => ({ key: day, label: day, kg: cell(kg, "kg") }))
      ),
      tables: LIVE.map(({ id, title }) => ({
        id,
        title,
        columns: [
          col(
            "label",
            title.replace("Production by ", "").replace(/^./, (letter) => letter.toUpperCase())
          ),
          col("kg", "KG", "kg"),
          col("bales", "Bales", "bales"),
          col("previous", "Previous KG", "kg"),
        ],
        rows: mergeRows(facts[id], previous[id]),
        detail: { [id]: "key" },
      })),
    }),
    alerts: [...coreAlerts(context, data), ...extras.flatMap((extra) => extra.alerts)].sort(
      (a, b) => rank[a.severity] - rank[b.severity]
    ),
  };
}
