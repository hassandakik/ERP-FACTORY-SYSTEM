/** Smart Production Planning: the plan, schedule and raw mix tables. */
import { addDays } from "@shared/factoryIntelligence/calendar";
import { rawMixFor, scheduleJobs } from "@shared/factoryIntelligence/planning";
import type { ReportRow } from "@shared/factoryIntelligence/report";
import { loadMaterialFacts } from "./costFacts";
import { dec, ratio, spoken } from "./decimal";
import { loadProductionFacts, totalFact } from "./productionFacts";
import { cell, col } from "./reportBuilder";
import { type ReportContext, withPeriod } from "./reportContext";

export const planKey = (line: { destinationId: number; item: string }) => `${line.destinationId}|${line.item}`;

export async function recentOutput(context: ReportContext) {
  const history = withPeriod(
    context,
    addDays(context.today, -context.config.targets.historyDays),
    addDays(context.today, -1)
  );
  const [facts, material] = await Promise.all([loadProductionFacts(history), loadMaterialFacts(history)]);
  const total = totalFact(facts);
  const activeDays = facts.day.length;
  // Table stock is calculated from the same bales, so only recorded waste says anything about yield.
  const yieldRate = ratio(total.kg, total.kg.plus(material.wasteKg));
  return {
    facts,
    total,
    dailyKg: activeDays > 0 ? total.kg.div(activeDays).toNumber() : 0,
    yieldRate: yieldRate === null ? null : Math.min(1, yieldRate.toNumber()),
  };
}

export function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(keyOf(row));
    if (group) group.push(row);
    else groups.set(keyOf(row), [row]);
  }
  return groups;
}

export const PLAN_COLUMNS = [
  col("item", "Article code"),
  col("label", "Item"),
  col("category", "Category"),
  col("destination", "Destination"),
  col("recommended", "Bales to produce", "bales"),
  col("priority", "Priority"),
  col("allocated", "From factory stock", "bales"),
  col("stock", "Destination stock", "bales"),
  col("factory", "Factory stock", "bales"),
  col("free", "Free factory stock", "bales", { optional: true }),
  col("transit", "In transit", "bales"),
  col("requirements", "Open orders", "bales"),
  col("monthly", "Average monthly sales", "kg"),
  col("forecast", "Forecast demand", "bales"),
  col("coverage", "Days of stock", "days"),
  col("safety", "Safety stock", "bales", { optional: true }),
  col("target", "Target stock", "bales", { optional: true }),
  col("suggested", "Suggested bales", "bales", { optional: true }),
  col("kg", "KG to produce", "kg"),
  col("hours", "Estimated hours", "hours"),
  col("confidence", "Confidence"),
  col("reason", "Reason"),
];

export function scheduleTable(
  id: string,
  title: string,
  first: string,
  days: ReturnType<typeof scheduleJobs>["days"],
  group: (day: string) => string
) {
  const groups = groupBy(days, (day) => group(day.day));
  return {
    id,
    title,
    columns: [col("label", first), col("kg", "KG", "kg"), col("items", "Items")],
    rows: [...groups].map(([label, list]): ReportRow => {
      const items = new Map<string, number>();
      for (const day of list)
        for (const { job, kg } of day.jobs) items.set(job.label, (items.get(job.label) ?? 0) + kg);
      return {
        key: label,
        label,
        kg: cell(
          list.reduce((sum, day) => sum + day.kg, 0),
          "kg"
        ),
        items: [...items].map(([name, kg]) => `${name} ${spoken(dec(kg))} KG`).join(", "),
      };
    }),
  };
}

export function rawMix(output: Awaited<ReturnType<typeof recentOutput>>, wanted: { category: string; kg: number }[]) {
  const needs = new Map<string, number>();
  for (const { category, kg } of wanted) needs.set(category, (needs.get(category) ?? 0) + kg);
  const shares = new Map(
    output.facts.category.map((fact) => [fact.key, ratio(fact.kg, output.total.kg)?.toNumber() ?? 0])
  );
  const mix = rawMixFor(
    [...new Set([...needs.keys(), ...(needs.size > 0 ? shares.keys() : [])])].map((category) => ({
      category,
      wantedKg: needs.get(category) ?? 0,
      share: shares.get(category) ?? 0,
    })),
    output.yieldRate
  );
  return {
    rawKg: mix.rawKg,
    withoutHistory: mix.withoutHistory,
    rows: mix.outputs
      .sort((a, b) => b.wantedKg - a.wantedKg || b.expectedKg - a.expectedKg)
      .map((entry): ReportRow => ({
        key: entry.category,
        label: entry.category,
        wanted: cell(entry.wantedKg, "kg"),
        share: cell(entry.share * 100, "percent"),
        expected: cell(entry.expectedKg, "kg"),
        extra: cell(entry.extraKg, "kg"),
      })),
  };
}
