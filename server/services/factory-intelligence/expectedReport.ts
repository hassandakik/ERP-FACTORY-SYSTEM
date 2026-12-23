/** Expected vs Actual Production. Variance is always actual less what was due by now. */
import type Decimal from "decimal.js";
import { addDays, monthOf, weekStart } from "@shared/factoryIntelligence/calendar";
import type { IntelligenceReport, ReportChart, ReportKpi, ReportTable } from "@shared/factoryIntelligence/report";
import { type Amount, dec, minus, percentOf, sumKnown } from "./decimal";
import { dayForecast } from "./breakEvenModel";
import {
  EMPTY_FACT,
  loadProductionFacts,
  type ProductionFact,
  type ProductionFacts,
  totalFact,
} from "./productionFacts";
import { kpi, report } from "./reportBuilder";
import { type ReportContext, warn, withPeriod } from "./reportContext";
import { type FactoryTarget, loadFactoryTarget, loadStoredTargets, NO_TARGET, type Target } from "./targetPlan";
import {
  targetStatus,
  type Line,
  lineRow,
  valuePerKg,
  type Mixable,
  mixLines,
  machineLines,
  workerLines,
  batchTable,
  lineTable,
} from "./targetLines";

function periodLines(facts: ProductionFacts, target: FactoryTarget, group: (day: string) => string): Line[] {
  const made = new Map<string, ProductionFact>();
  const targets = new Map<string, Target>();
  for (const day of facts.day) {
    const key = group(day.key);
    const sum = made.get(key) ?? { ...EMPTY_FACT, key, label: key };
    made.set(key, {
      ...sum,
      kg: sum.kg.plus(day.kg),
      bales: sum.bales + day.bales,
      value: sumKnown([sum.value, day.value]),
      unpricedKg: sum.unpricedKg.plus(day.unpricedKg),
    });
  }
  for (const [day, value] of target.byDay) {
    const sum = targets.get(group(day)) ?? NO_TARGET;
    targets.set(group(day), { full: sumKnown([sum.full, value.full]), due: sumKnown([sum.due, value.due]) });
  }
  return [...new Set([...made.keys(), ...targets.keys()])].sort().map((key) => {
    const fact = made.get(key) ?? { ...EMPTY_FACT, key, label: key };
    return {
      key,
      label: key,
      kg: targets.get(key) ?? NO_TARGET,
      bales: NO_TARGET,
      made: fact,
      valuePerKg: valuePerKg(fact),
      source: "Factory target",
    };
  });
}

function hourLines(context: ReportContext, facts: ProductionFacts, target: FactoryTarget): Line[] {
  const made = new Map(facts.hour.map((fact) => [fact.key, fact]));
  const single = context.from === context.to;
  const keys = new Set([...(single ? Object.keys(target.hours) : []), ...made.keys()]);
  return [...keys]
    .sort((a, b) => (Number(a) || 99) - (Number(b) || 99))
    .map((key) => {
      const fact = made.get(key) ?? { ...EMPTY_FACT, key };
      const full = single && target.hours[key] !== undefined ? dec(target.hours[key]) : null;
      const future = context.from > context.today;
      const minutes =
        context.from < context.today
          ? 60
          : future
            ? 0
            : Math.min(Math.max(context.minuteNow - Number(key) * 60, 0), 60);
      const label = /^\d+$/.test(key) ? `${key.padStart(2, "0")}:00` : "Time not recorded";
      return {
        key,
        label,
        kg: { full, due: full?.times(minutes).div(60) ?? null },
        bales: NO_TARGET,
        made: fact,
        valuePerKg: valuePerKg(fact),
        source: full === null ? "None" : "Pressing target",
      };
    });
}

const SOURCE_NOTE: Record<FactoryTarget["source"], string> = {
  pressing: "Pressing hall hourly targets.",
  analytical: "Analytical factory target.",
  assumption: "Daily KG target from the settings.",
  none: "No target is set for this period.",
};

export interface TargetSummary {
  target: FactoryTarget;
  achievement: Amount;
  expected: Decimal | null;
}

export async function loadTargetSummary(context: ReportContext, kg: Decimal): Promise<TargetSummary> {
  const target = await loadFactoryTarget(context, await loadStoredTargets(context.companyId, context.from, context.to));
  return { target, achievement: percentOf(kg, target.kg.due), expected: target.kg.due };
}

function expectedKpis(context: ReportContext, target: FactoryTarget, total: ReturnType<typeof totalFact>): ReportKpi[] {
  const achievement = percentOf(total.kg, target.kg.due);
  const status = targetStatus(achievement, context.config.targets);
  const today = context.from === context.today && context.to === context.today;
  const bales = dec(total.bales);
  return [
    kpi("achievement", "Target achievement", achievement, {
      kind: "percent",
      source: "recorded",
      note: "Actual KG ÷ KG due by now.",
      tone:
        status === "On target"
          ? "good"
          : status === "Near target"
            ? "warn"
            : status === "Below target"
              ? "bad"
              : undefined,
      table: "day",
    }),
    kpi("actual", "Actual KG", total.kg, {
      kind: "kg",
      source: "recorded",
      note: "Finished bales of the period.",
      table: "item",
    }),
    kpi("due", "Expected KG by now", target.kg.due, {
      kind: "kg",
      source: "estimated",
      note: `${SOURCE_NOTE[target.source]} Counted up to the current time.`,
      table: "hour",
    }),
    kpi("variance", "Variance KG", minus(total.kg, target.kg.due), {
      kind: "kg",
      source: "estimated",
      note: "Actual less expected by now.",
      table: "day",
    }),
    kpi("full", "Full target KG", target.kg.full, {
      kind: "kg",
      source: "recorded",
      note: `${SOURCE_NOTE[target.source]} The whole period.`,
    }),
    kpi("bales", "Actual bales", bales, { kind: "bales", source: "recorded", note: "Finished bales of the period." }),
    kpi("forecast", "Forecast end of day KG", today ? dayForecast(context, total.kg).endOfDayKg : null, {
      kind: "kg",
      source: "estimated",
      note: "Today at the average pace so far.",
    }),
  ];
}

function expectedCharts(context: ReportContext, facts: ProductionFacts, target: FactoryTarget): ReportChart[] {
  const days = periodLines(facts, target, (day) => day);
  return [
    {
      id: "hour",
      title: context.from === context.to ? "Production by hour" : "Production by hour of the day (whole period)",
      type: "bar",
      kind: "kg",
      labelKey: "label",
      series: [
        { key: "actual_kg", label: "Actual KG" },
        { key: "full_kg", label: "Target KG" },
      ],
      rows: hourLines(context, facts, target).map((line) => lineRow(context, line)),
    },
    {
      id: "day",
      title: "Actual and target by day",
      type: "bar",
      kind: "kg",
      labelKey: "label",
      series: [
        { key: "actual_kg", label: "Actual KG" },
        { key: "full_kg", label: "Target KG" },
      ],
      rows: (days.length > 92 ? periodLines(facts, target, monthOf) : days).map((line) => lineRow(context, line)),
    },
  ];
}

/** The same lines by hour, day, week and month. */
function timeTables(context: ReportContext, facts: ProductionFacts, target: FactoryTarget): ReportTable[] {
  return [
    lineTable(
      context,
      { id: "hour", title: "By hour", first: "Hour", detail: "hour" },
      hourLines(context, facts, target)
    ),
    lineTable(
      context,
      { id: "day", title: "By day", first: "Date", detail: "day" },
      periodLines(facts, target, (day) => day)
    ),
    {
      ...lineTable(
        context,
        { id: "week", title: "By week", first: "Week starting", detail: "day" },
        periodLines(facts, target, weekStart)
      ),
      detail: undefined,
    },
    {
      ...lineTable(
        context,
        { id: "month", title: "By month", first: "Month", detail: "day" },
        periodLines(facts, target, monthOf)
      ),
      detail: undefined,
    },
  ];
}

export async function expectedReport(context: ReportContext): Promise<IntelligenceReport> {
  const historyDays = context.config.targets.historyDays;
  const [facts, history] = await Promise.all([
    loadProductionFacts(context),
    loadProductionFacts(withPeriod(context, addDays(context.from, -historyDays), addDays(context.from, -1))),
  ]);
  const stored = await loadStoredTargets(context.companyId, context.from, context.to);
  const target = await loadFactoryTarget(context, stored);
  const total = totalFact(facts);
  if (target.source === "none")
    warn(context, "no_target", "No factory target covers this period. Set pressing targets, or a target on this page.");
  if (totalFact(history).bales === 0)
    warn(
      context,
      "no_history",
      `Nothing was produced in the previous ${historyDays} days, so the item mix cannot be estimated.`,
      "info"
    );
  if (!context.selling) context.warnings.delete("missing_prices");
  const machines = await machineLines(context, facts, stored);
  const workers = await workerLines(context, facts, stored);
  const batches = await batchTable(context, facts, history, stored);
  const mixNote = `Without its own target, a line gets its share of the factory target from the previous ${historyDays} days (estimated).`;
  const mix = (id: Mixable, title: string, first: string) =>
    lineTable(
      context,
      { id, title, first, detail: id, note: mixNote },
      mixLines(context, id, { facts, history }, target, stored)
    );
  return report(context, "expected-actual", {
    kpis: expectedKpis(context, target, total),
    charts: expectedCharts(context, facts, target),
    tables: [
      mix("item", "By item", "Item"),
      mix("category", "By category", "Category"),
      mix("grade", "By grade", "Grade"),
      mix("department", "By department", "Department"),
      lineTable(
        context,
        {
          id: "worker",
          title: "By worker",
          first: "Worker",
          detail: "worker",
          note: "Uses the Production Targets of each worker, less absent days. Each bale counts for one worker only.",
        },
        workers
      ),
      lineTable(
        context,
        { id: "machine", title: "By pressing machine", first: "Machine", detail: "machine" },
        machines
      ),
      lineTable(
        context,
        {
          id: "batch",
          title: "By mix batch",
          first: "Mix batch",
          detail: "batch",
          note: `Expected output is the batch weight × the yield of the previous ${historyDays} days (estimated).`,
        },
        batches
      ),
      ...timeTables(context, facts, target),
    ],
  });
}
