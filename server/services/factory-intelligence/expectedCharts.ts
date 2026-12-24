/** The charts of Expected vs Actual Production. */
import { addDays, monthOf } from "@shared/factoryIntelligence/calendar";
import type { ReportChart } from "@shared/factoryIntelligence/report";
import { dec, sumKnown } from "./decimal";
import { EMPTY_FACT, loadProductionFacts, type ProductionFact, type ProductionFacts } from "./productionFacts";
import { TREND_DAYS } from "./profitReport";
import { type ReportContext, withPeriod } from "./reportContext";
import { type Line, lineRow, valuePerKg } from "./targetLines";
import { type FactoryTarget, loadFactoryTarget, loadStoredTargets, NO_TARGET, type Target } from "./targetPlan";

export function periodLines(facts: ProductionFacts, target: FactoryTarget, group: (day: string) => string): Line[] {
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

export function hourLines(context: ReportContext, facts: ProductionFacts, target: FactoryTarget): Line[] {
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
        source: full === null ? "None" : "Factory target",
      };
    });
}

type Period = { facts: ProductionFacts; target: FactoryTarget };

/** One day is a single bar, so its chart shows the two weeks that lead to it. */
export async function recentDays(context: ReportContext): Promise<Period> {
  const recent = withPeriod(context, addDays(context.to, 1 - TREND_DAYS), context.to);
  const stored = await loadStoredTargets(recent.companyId, recent.from, recent.to);
  const [facts, target] = await Promise.all([loadProductionFacts(recent), loadFactoryTarget(recent, stored)]);
  return { facts, target };
}

export function expectedCharts(
  context: ReportContext,
  facts: ProductionFacts,
  target: FactoryTarget,
  recent: Period | null
): ReportChart[] {
  const days = periodLines(recent?.facts ?? facts, recent?.target ?? target, (day) => day);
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
      title: recent ? `Actual and target, last ${TREND_DAYS} days` : "Actual and target by day",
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
