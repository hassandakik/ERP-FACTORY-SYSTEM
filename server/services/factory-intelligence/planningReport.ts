/** Smart Production Planning: suggested bales per destination, and the raw mix they would need. */
import { addDays, daysBetween, scheduledMinutes } from "@shared/factoryIntelligence/calendar";
import { type DemandLine, planProduction, scheduleJobs } from "@shared/factoryIntelligence/planning";
import type { PlanningReport } from "@shared/factoryIntelligence/report";
import { dec, ratio, spoken } from "./decimal";
import {
  authorizedDestinations,
  type DestinationData,
  destinationCompany,
  type FactoryItem,
  loadDestinations,
  loadFactoryItems,
  loadOpenRequirements,
} from "./planningData";
import { planningHeadline } from "./headlines";
import { report } from "./reportBuilder";
import { type ReportContext, warn } from "./reportContext";
import { planKey, rawMix, recentOutput } from "./planningTables";
import { destinationChart, planKpis, planTables } from "./planningView";

/** Replaces the suggestion for one line in this analysis only; keyed `companyId|article`. */
export type PlanOverrides = Record<string, number>;

function demandLines(
  context: ReportContext,
  items: FactoryItem[],
  data: DestinationData,
  requirements: Map<string, number>,
  window: { from: string; to: string }
): DemandLine[] {
  const windowDays = daysBetween(window.from, window.to) + 1;
  return items.flatMap((item) =>
    [...(data.matched.get(item.item)?.values() ?? [])].map((target): DemandLine => {
      const { metrics } = target;
      const first = metrics.first ? String(metrics.first).slice(0, 10) : null;
      // An item first sold inside the window is averaged from that day, so a new item is not understated.
      const soldDays = first && first > window.from ? Math.max(7, daysBetween(first, context.today)) : windowDays;
      return {
        item: item.item,
        destinationId: target.company.id,
        sold: Math.max(0, Number(metrics.sold)),
        soldDays: Math.min(soldDays, windowDays),
        stock: Number(metrics.stock),
        incoming: metrics.otw === null || metrics.otw === undefined ? null : Number(metrics.otw),
        requirements: requirements.get(planKey({ destinationId: target.company.id, item: item.item })) ?? 0,
      };
    })
  );
}

type RecentOutput = Awaited<ReturnType<typeof recentOutput>>;
export type SizedPlan = ReturnType<typeof sizePlan>;

const PRIORITY = { High: 0, Medium: 1, Low: 2, None: 3 } as const;

/** Open customer orders of each selected destination, by article. */
function placeRequirements(
  context: ReportContext,
  openOrders: Awaited<ReturnType<typeof loadOpenRequirements>>,
  data: DestinationData
): Map<string, number> {
  const requirements = new Map<string, number>();
  let unplacedOrders = 0;
  for (const row of openOrders) {
    const company = destinationCompany(row.destination, data.companies);
    if (company === null) unplacedOrders += Number(row.open);
    else {
      const key = planKey({ destinationId: company, item: row.item });
      requirements.set(key, (requirements.get(key) ?? 0) + Number(row.open));
    }
  }
  if (unplacedOrders > 0)
    warn(
      context,
      "orders_without_destination",
      `${unplacedOrders} open order bales have a destination that is not one selected company, so they are not in the plan.`,
      "info"
    );
  return requirements;
}

/** The suggestion per line, with the reader's own numbers, its KG and the capacity it is measured against. */
function sizePlan(
  context: ReportContext,
  input: {
    items: FactoryItem[];
    data: DestinationData;
    requirements: Map<string, number>;
    window: { from: string; to: string };
    output: RecentOutput;
    overrides: PlanOverrides;
  }
) {
  const { planning, schedule } = context.config;
  const { items, data, requirements, output } = input;
  const byItem = new Map(items.map((item) => [item.item, item]));
  const averageBaleKg = ratio(output.total.kg, dec(output.total.bales))?.toNumber() ?? null;
  const kgOf = (item: string) => byItem.get(item)?.kgPerBale ?? averageBaleKg ?? 0;
  const capacity = planning.capacityKgPerDay ?? output.dailyKg;
  const kgPerHour = capacity / (scheduledMinutes(schedule) / 60);
  const companyName = new Map(data.companies.map((company) => [company.id, company.name]));
  const lines = planProduction(
    demandLines(context, items, data, requirements, input.window),
    new Map(items.map((item) => [item.item, item.free])),
    planning
  )
    .map((line) => ({ ...line, final: input.overrides[planKey(line)] ?? line.recommended }))
    .sort((a, b) => PRIORITY[a.priority] - PRIORITY[b.priority] || b.final - a.final);
  const kg = (line: (typeof lines)[number]) => line.final * kgOf(line.item);
  const wanted = lines.filter((line) => line.final > 0);
  const totalKg = wanted.reduce((sum, line) => sum + kg(line), 0);
  if (wanted.length > 0 && capacity <= 0)
    warn(
      context,
      "no_capacity",
      "No recent production and no capacity setting, so hours and dates cannot be estimated."
    );
  return { byItem, capacity, kgPerHour, companyName, lines, wanted, kg, totalKg };
}

function schedulePlan(context: ReportContext, sized: SizedPlan) {
  const { byItem, capacity, wanted, kg } = sized;
  const plan = scheduleJobs(
    wanted.map((line) => ({
      key: planKey(line),
      label: byItem.get(line.item)?.name ?? line.item,
      kg: kg(line),
      bales: line.final,
    })),
    addDays(context.today, 1),
    capacity,
    context.config.schedule
  );
  if (plan.unscheduledKg > 0 && capacity > 0)
    warn(
      context,
      "over_capacity",
      `${spoken(dec(plan.unscheduledKg))} KG do not fit in the next 92 days at ${spoken(dec(capacity))} KG a day.`
    );
  return plan;
}

function mixFor(context: ReportContext, output: RecentOutput, sized: SizedPlan) {
  const { byItem, wanted, kg } = sized;
  const mixRows = rawMix(
    output,
    wanted.map((line) => ({ category: byItem.get(line.item)?.category ?? "", kg: kg(line) }))
  );
  if (mixRows.withoutHistory.length > 0)
    warn(
      context,
      "mix_without_history",
      `No recent production of ${mixRows.withoutHistory.join(", ")}, so they are not in the raw mix estimate.`
    );
  return mixRows;
}

export async function planningReport(
  context: ReportContext,
  options: { companyIds: number[]; overrides: PlanOverrides }
): Promise<PlanningReport> {
  const { planning } = context.config;
  const window = { from: addDays(context.today, 1 - planning.demandDays), to: context.today };
  const now = { ...context, from: context.today, to: context.today };
  const { items, identities } = await loadFactoryItems(now);
  const destinations = await authorizedDestinations(context.userId, context.companyId);
  // Without a choice of its own the plan covers every company the reader can open.
  const everyCompany = options.companyIds.length === 0;
  const companyIds = everyCompany ? destinations.map((company) => company.id) : options.companyIds;
  const data = await loadDestinations(context, companyIds, window, identities);
  const [openOrders, output] = [await loadOpenRequirements(context.companyId), await recentOutput(context)];
  if (companyIds.length === 0) warn(context, "no_destinations", "Choose the destination companies to plan for.");
  else if (everyCompany)
    warn(
      context,
      "all_destinations",
      "The plan covers every company you can open. Choose fewer under Planning choices, or save your choice in the settings.",
      "info"
    );
  if (data.issues.length > 0)
    warn(
      context,
      "unmatched_items",
      `Items not in the plan because their code or unit does not match: ${data.issues.length}. See Items to check.`
    );

  const requirements = placeRequirements(context, openOrders, data);

  const sized = sizePlan(context, { items, data, requirements, window, output, overrides: options.overrides });
  const plan = schedulePlan(context, sized);
  const mix = mixFor(context, output, sized);
  const { wanted, totalKg, capacity } = sized;
  const base = report(context, "production-planning", {
    headline: planningHeadline({
      bales: wanted.reduce((sum, line) => sum + line.final, 0),
      companies: data.companies.length,
      days: capacity > 0 ? totalKg / capacity : null,
      high: wanted.filter((line) => line.priority === "High").length,
    }),
    kpis: planKpis(planning.capacityKgPerDay, sized, mix.rawKg),
    charts: [destinationChart(sized, data)],
    tables: planTables(sized, plan.days, mix.rows, data),
  });
  return {
    ...base,
    destinations,
    selected: data.companies.map((company) => company.id),
    choices: {
      companyIds,
      demandDays: planning.demandDays,
      coverageDays: planning.coverageDays,
      safetyDays: planning.safetyDays,
      leadTimeDays: planning.leadTimeDays,
      capacityKgPerDay: planning.capacityKgPerDay,
      overrides: options.overrides,
    },
  };
}
