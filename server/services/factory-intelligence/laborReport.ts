/** Labor Cost per KG: earned pay against KG, bales and hours. */
import { addDays, monthOf, weekStart } from "@shared/factoryIntelligence/calendar";
import type {
  IntelligenceReport,
  ReportChart,
  ReportKpi,
  ReportRow,
  ReportTable,
} from "@shared/factoryIntelligence/report";
import { type Amount, dec, percentOf, ratio, ZERO } from "./decimal";
import { EMPTY_LABOR, type LaborFact, type LaborFacts, loadLaborFacts } from "./laborFacts";
import {
  EMPTY_FACT,
  loadProductionFacts,
  type ProductionFact,
  type ProductionFacts,
  totalFact,
} from "./productionFacts";
import { cell, col, kpi, report } from "./reportBuilder";
import { laborHeadline } from "./headlines";
import { TREND_DAYS } from "./profitReport";
import { previousContext, type ReportContext, warn, withPeriod } from "./reportContext";
import { trendRows } from "./profitTables";

type Spec = { id: string; title: string; first: string; detail?: string; note?: string };

function laborColumns(first: string) {
  return [
    col("label", first),
    col("total", "Labor cost", "money"),
    col("base", "Pay", "money"),
    col("transport", "Transport", "money", { optional: true }),
    col("overtime", "Overtime", "money"),
    col("bonus", "Bonus", "money"),
    col("hours", "Hours", "hours"),
    col("days", "Days attended", "count", { optional: true }),
    col("kg", "KG", "kg"),
    col("bales", "Bales", "bales"),
    col("cost_kg", "Labor / KG", "rate"),
    col("cost_bale", "Labor / bale", "money"),
    col("kg_hour", "KG / hour", "kg"),
  ];
}

function laborRow(labor: LaborFact, made: ProductionFact): ReportRow {
  return {
    key: labor.key,
    label: labor.label || labor.key,
    department: labor.department,
    total: cell(labor.total, "money"),
    base: cell(labor.base, "money"),
    transport: cell(labor.transport, "money"),
    overtime: cell(labor.overtime, "money"),
    bonus: cell(labor.bonus, "money"),
    hours: cell(labor.hours, "hours"),
    days: cell(labor.attendedDays, "money"),
    kg: cell(made.kg, "kg"),
    bales: made.bales,
    cost_kg: cell(ratio(labor.total, made.kg), "rate"),
    cost_bale: cell(ratio(labor.total, dec(made.bales)), "money"),
    kg_hour: cell(ratio(made.kg, labor.hours), "kg"),
  };
}

function table(
  spec: Spec,
  rows: LaborFact[],
  production: Map<string, ProductionFact>,
  keyOf = (key: string) => key
): ReportTable {
  return {
    id: spec.id,
    title: spec.title,
    ...(spec.note ? { note: spec.note } : {}),
    columns: laborColumns(spec.first),
    rows: rows.map((row) => laborRow(row, production.get(keyOf(row.key)) ?? EMPTY_FACT)),
    ...(spec.detail ? { detail: { [spec.detail]: "key" } } : {}),
  };
}

const byKey = (facts: ProductionFact[]) => new Map(facts.map((fact) => [fact.key, fact]));

function rollUp<T extends LaborFact | ProductionFact>(
  facts: T[],
  group: (day: string) => string,
  add: (a: T, b: T) => T
) {
  const groups = new Map<string, T>();
  for (const fact of facts) {
    const key = group(fact.key);
    const sum = groups.get(key);
    groups.set(key, { ...(sum ? add(sum, fact) : fact), key, label: key });
  }
  return [...groups.values()];
}

const addLabor = (a: LaborFact, b: LaborFact): LaborFact => ({
  ...a,
  base: a.base.plus(b.base),
  transport: a.transport.plus(b.transport),
  overtime: a.overtime.plus(b.overtime),
  bonus: a.bonus.plus(b.bonus),
  total: a.total.plus(b.total),
  direct: a.direct.plus(b.direct),
  indirect: a.indirect.plus(b.indirect),
  hours: a.hours.plus(b.hours),
  attendedDays: a.attendedDays.plus(b.attendedDays),
});
const addMade = (a: ProductionFact, b: ProductionFact): ProductionFact => ({
  ...a,
  kg: a.kg.plus(b.kg),
  bales: a.bales + b.bales,
});

/** A press is shared, so its crew's cost is divided by the KG each member finished on it. */
function machineRows(labor: LaborFacts, facts: ProductionFacts): ReportRow[] {
  const total = labor.total[0] ?? EMPTY_LABOR;
  const kg = totalFact(facts).kg;
  return facts.machine.map((machine) => {
    const cost = ratio(machine.kg, kg)?.times(total.direct) ?? null;
    return {
      key: machine.key,
      label: machine.label,
      kg: cell(machine.kg, "kg"),
      bales: machine.bales,
      total: cell(cost, "money"),
      cost_kg: cell(ratio(cost, machine.kg), "rate"),
    };
  });
}

function laborKpis(
  context: ReportContext,
  labor: LaborFacts,
  total: LaborFact,
  made: ProductionFact,
  rates: { perKg: Amount; previousPerKg: Amount }
): ReportKpi[] {
  const { perKg, previousPerKg } = rates;
  const kind = labor.source === "payroll" ? "recorded" : "estimated";
  const basis =
    labor.source === "payroll"
      ? "Payroll rows, spread evenly over the days they cover."
      : "Accrued from attendance at each person's current pay rate, up to now for today; not posted payroll.";
  const people = dec(total.people);
  const money = (id: string, label: string, value: Amount, note: string, target = "person") =>
    kpi(id, label, value, { kind: "money", source: kind, note, table: target });
  return [
    kpi("cost_kg", "Labor cost per KG", perKg, {
      kind: "rate",
      source: kind,
      note: "Labor cost ÷ finished KG.",
      previous: previousPerKg,
      table: "day",
    }),
    money("total", "Total labor cost", total.total, basis),
    money("direct", "Direct labor", total.direct, "Departments that are not marked indirect.", "department"),
    money("indirect", "Indirect labor", total.indirect, "Departments marked indirect in the settings.", "department"),
    money(
      "accrual",
      "Salary accrual per day",
      ratio(total.base.plus(total.transport), dec(labor.day.length)),
      "Pay and transport ÷ days of the period.",
      "day"
    ),
    money("overtime", "Overtime", total.overtime, "Approved attendance overtime × overtime rate."),
    money("bonus", "Bonuses", total.bonus, "Worker bonuses and posted target bonuses, on their production date."),
    kpi("hours", "Labor hours", total.hours, {
      kind: "hours",
      source: "estimated",
      note: "Approved machine hours; otherwise attended days × scheduled hours.",
      table: "person",
    }),
    kpi("cost_bale", "Labor cost per bale", ratio(total.total, dec(made.bales)), {
      kind: "money",
      source: kind,
      note: "Labor cost ÷ finished bales.",
    }),
    kpi("kg_person", "KG per employee", ratio(made.kg, people), {
      kind: "kg",
      source: "recorded",
      note: "Finished KG ÷ people who attended.",
    }),
    kpi("kg_hour", "KG per labor hour", ratio(made.kg, total.hours), {
      kind: "kg",
      source: "estimated",
      note: "Finished KG ÷ labor hours.",
    }),
    ...(context.selling
      ? [
          kpi("value_share", "Labor as % of production value", percentOf(total.total, made.value), {
            kind: "percent",
            source: "estimated",
            note: "Labor cost ÷ production value.",
          }),
        ]
      : []),
  ];
}

function laborTables(labor: LaborFacts, facts: ProductionFacts): ReportTable[] {
  return [
    table(
      {
        id: "person",
        title: "By employee",
        first: "Employee",
        note: "Each bale is credited to the one worker who finished it, so linked teams are not counted twice.",
      },
      labor.person,
      byKey(facts.worker.map((fact) => ({ ...fact, key: `w${fact.key}` })))
    ),
    table(
      { id: "department", title: "By department", first: "Department", detail: "department" },
      labor.department,
      byKey(facts.department)
    ),
    {
      id: "machine",
      title: "By pressing machine",
      note: "Estimated: direct labor is shared by the KG confirmed on each machine.",
      columns: [
        col("label", "Machine"),
        col("kg", "KG", "kg"),
        col("bales", "Bales", "bales"),
        col("total", "Labor share", "money"),
        col("cost_kg", "Labor / KG", "rate"),
      ],
      rows: machineRows(labor, facts),
      detail: { machine: "key" },
    },
    table({ id: "day", title: "By day", first: "Date", detail: "day" }, labor.day, byKey(facts.day)),
    table(
      { id: "week", title: "By week", first: "Week starting" },
      rollUp(labor.day, weekStart, addLabor),
      byKey(rollUp(facts.day, weekStart, addMade))
    ),
    table({ id: "month", title: "By month", first: "Month" }, labor.month, byKey(rollUp(facts.day, monthOf, addMade))),
  ];
}

async function costPerKg(context: ReportContext): Promise<Amount> {
  const [labor, facts] = await Promise.all([loadLaborFacts(context), loadProductionFacts(context)]);
  return ratio(labor.total[0]?.total ?? null, totalFact(facts).kg);
}

function noteAssumption(context: ReportContext) {
  const { source, perKg: assumedPerKg } = context.config.labor;
  if (source === "per_kg")
    warn(
      context,
      "labor_per_kg_assumption",
      `Profit uses the assumed ${assumedPerKg ?? "(not set)"} USD per KG; this page shows the attendance accrual to compare it with.`,
      "info"
    );
}

/** One day is a single point, so its chart shows the two weeks that lead to it. */
async function laborTrend(context: ReportContext, labor: LaborFacts, facts: ProductionFacts): Promise<ReportChart> {
  const single = context.from === context.to;
  const recent = single ? withPeriod(context, addDays(context.to, 1 - TREND_DAYS), context.to) : context;
  const [trendLabor, trendFacts] = single
    ? await Promise.all([loadLaborFacts(recent), loadProductionFacts(recent)])
    : [labor, facts];
  const madeOn = byKey(trendFacts.day);
  const days = trendRows(
    context,
    // A day off has labor but no output, so it has no cost per KG to draw.
    trendLabor.day.filter((day) => madeOn.has(day.key)).map((day) => laborRow(day, madeOn.get(day.key) ?? EMPTY_FACT)),
    ["total", "kg"]
  ).map((row) => ({ ...row, cost_kg: cell(ratio(known(row.total), known(row.kg)), "rate") }));
  return {
    id: "trend",
    title: single ? `Labor cost per KG, last ${TREND_DAYS} days` : "Labor cost per KG",
    type: "line",
    kind: "rate",
    labelKey: "label",
    series: [{ key: "cost_kg", label: "Labor / KG" }],
    rows: days,
  };
}

export async function laborReport(context: ReportContext): Promise<IntelligenceReport> {
  const before = previousContext(context);
  const [labor, facts] = await Promise.all([loadLaborFacts(context), loadProductionFacts(context)]);
  // Value is only a comparison here, so its price warnings belong to the profit report.
  context.warnings.delete("price_history_missing");
  const total = labor.total[0] ?? EMPTY_LABOR;
  const made = totalFact(facts);
  const previousPerKg = context.allTime ? null : await costPerKg(before);
  const perKg = ratio(total.total, made.kg);
  noteAssumption(context);
  return report(context, "labor-cost", {
    previous: context.allTime ? undefined : before,
    headline: laborHeadline(context, perKg, previousPerKg, context.allTime ? null : before),
    kpis: laborKpis(context, labor, total, made, { perKg, previousPerKg }),
    charts: [await laborTrend(context, labor, facts)],
    tables: laborTables(labor, facts),
  });
}

function known(value: unknown): Amount {
  return typeof value === "number" ? dec(value) : value === null ? null : ZERO;
}
