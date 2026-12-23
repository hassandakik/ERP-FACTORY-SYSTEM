/** Smart Production Planning: suggested bales per destination, and the raw mix they would need. */
import { addDays, daysBetween, monthOf, scheduledMinutes, weekStart } from "@shared/factoryIntelligence/calendar";
import { type DemandLine, planProduction, scheduleJobs } from "@shared/factoryIntelligence/planning";
import type { PlanningReport, ReportRow } from "@shared/factoryIntelligence/report";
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
import { cell, col, kpi, report } from "./reportBuilder";
import { type ReportContext, warn } from "./reportContext";
import { groupBy, recentOutput, PLAN_COLUMNS, scheduleTable, rawMix } from "./planningTables";

/** Replaces the suggestion for one line in this analysis only; keyed `companyId|article`. */
export type PlanOverrides = Record<string, number>;

export const planKey = (line: { destinationId: number; item: string }) => `${line.destinationId}|${line.item}`;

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

const PRIORITY = { High: 0, Medium: 1, Low: 2, None: 3 } as const;

export async function planningReport(
  context: ReportContext,
  options: { companyIds: number[]; overrides: PlanOverrides }
): Promise<PlanningReport> {
  const { planning, schedule } = context.config;
  const window = { from: addDays(context.today, 1 - planning.demandDays), to: context.today };
  const now = { ...context, from: context.today, to: context.today };
  const { items, identities } = await loadFactoryItems(now);
  const destinations = await authorizedDestinations(context.userId, context.companyId);
  const data = await loadDestinations(context, options.companyIds, window, identities);
  const [openOrders, output] = [await loadOpenRequirements(context.companyId), await recentOutput(context)];
  if (options.companyIds.length === 0)
    warn(context, "no_destinations", "Choose the destination companies to plan for.");
  if (data.issues.length > 0)
    warn(
      context,
      "unmatched_items",
      `Items not in the plan because their code or unit does not match: ${data.issues.length}. See Items to check.`
    );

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

  const byItem = new Map(items.map((item) => [item.item, item]));
  const averageBaleKg = ratio(output.total.kg, dec(output.total.bales))?.toNumber() ?? null;
  const kgOf = (item: string) => byItem.get(item)?.kgPerBale ?? averageBaleKg ?? 0;
  const capacity = planning.capacityKgPerDay ?? output.dailyKg;
  const kgPerHour = capacity / (scheduledMinutes(schedule) / 60);
  const companyName = new Map(data.companies.map((company) => [company.id, company.name]));
  const lines = planProduction(
    demandLines(context, items, data, requirements, window),
    new Map(items.map((item) => [item.item, item.free])),
    planning
  )
    .map((line) => ({ ...line, final: options.overrides[planKey(line)] ?? line.recommended }))
    .sort((a, b) => PRIORITY[a.priority] - PRIORITY[b.priority] || b.final - a.final);
  type Line = (typeof lines)[number];
  const kg = (line: Line) => line.final * kgOf(line.item);
  const wanted = lines.filter((line) => line.final > 0);
  const totalKg = wanted.reduce((sum, line) => sum + kg(line), 0);
  if (wanted.length > 0 && capacity <= 0)
    warn(
      context,
      "no_capacity",
      "No recent production and no capacity setting, so hours and dates cannot be estimated."
    );
  const plan = scheduleJobs(
    wanted.map((line) => ({
      key: planKey(line),
      label: byItem.get(line.item)?.name ?? line.item,
      kg: kg(line),
      bales: line.final,
    })),
    addDays(context.today, 1),
    capacity,
    schedule
  );
  if (plan.unscheduledKg > 0 && capacity > 0)
    warn(
      context,
      "over_capacity",
      `${spoken(dec(plan.unscheduledKg))} KG do not fit in the next 92 days at ${spoken(dec(capacity))} KG a day.`
    );

  const planRow = (line: Line): ReportRow => {
    const item = byItem.get(line.item);
    return {
      key: planKey(line),
      item: line.item,
      label: item?.name ?? line.item,
      category: item?.category ?? null,
      destination: companyName.get(line.destinationId) ?? null,
      stock: line.stock,
      factory: item?.stock ?? 0,
      free: item?.free ?? 0,
      transit: line.incoming,
      requirements: line.requirements,
      monthly: cell(line.dailyDemand * 30, "money"),
      forecast: line.forecast,
      coverage: line.daysOfStock === null ? null : cell(line.daysOfStock, "count"),
      safety: line.safety,
      target: line.targetStock,
      allocated: line.allocated,
      suggested: line.recommended,
      recommended: line.final,
      kg: cell(kg(line), "kg"),
      hours: kgPerHour > 0 ? cell(kg(line) / kgPerHour, "hours") : null,
      priority: line.priority,
      confidence: line.confidence,
      reason:
        line.final === line.recommended ? line.reason : `Changed by hand from ${line.recommended}; ${line.reason}`,
    };
  };

  const consolidated = [...groupBy(lines, (line) => line.item)].map(([item, list]): ReportRow => {
    const sum = (pick: (line: Line) => number) => list.reduce((total, line) => total + pick(line), 0);
    return {
      key: item,
      item,
      label: byItem.get(item)?.name ?? item,
      category: byItem.get(item)?.category ?? null,
      stock: sum((line) => line.stock),
      factory: byItem.get(item)?.stock ?? 0,
      free: byItem.get(item)?.free ?? 0,
      monthly: cell(sum((line) => line.dailyDemand) * 30, "money"),
      allocated: sum((line) => line.allocated),
      recommended: sum((line) => line.final),
      kg: cell(sum(kg), "kg"),
    };
  });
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

  const base = report(context, "production-planning", {
    kpis: [
      kpi(
        "bales",
        "Bales to produce",
        dec(wanted.reduce((sum, line) => sum + line.final, 0)),
        "bales",
        "estimated",
        "Target stock and open requirements, less stock, transit and free factory bales.",
        { table: "plan" }
      ),
      kpi("kg", "KG to produce", dec(totalKg), "kg", "estimated", "Suggested bales × average bale weight.", {
        table: "plan",
      }),
      kpi(
        "allocated",
        "Bales from factory stock",
        dec(lines.reduce((sum, line) => sum + line.allocated, 0)),
        "bales",
        "estimated",
        "Free factory bales set against these needs. Nothing is reserved.",
        { table: "plan" }
      ),
      kpi(
        "days",
        "Working days needed",
        capacity > 0 ? dec(totalKg / capacity) : null,
        "days",
        "estimated",
        planning.capacityKgPerDay === null ? "At the recent average daily output." : "At the capacity in the settings.",
        { table: "daily" }
      ),
      kpi(
        "raw",
        "Raw material needed",
        mixRows.rawKg === null ? null : dec(mixRows.rawKg),
        "kg",
        "estimated",
        "Enough mix for the category that is hardest to get, at the recent yield.",
        { table: "mix" }
      ),
      kpi(
        "high",
        "High-priority lines",
        dec(wanted.filter((line) => line.priority === "High").length),
        "count",
        "estimated",
        "Stock ends before new production can arrive, or open orders are waiting.",
        { table: "plan" }
      ),
    ],
    charts: [
      {
        id: "destination",
        title: "KG to produce by destination",
        type: "bar",
        kind: "kg",
        labelKey: "label",
        series: [{ key: "kg", label: "KG" }],
        rows: data.companies.map((company) => ({
          label: company.name,
          kg: cell(
            wanted.filter((line) => line.destinationId === company.id).reduce((sum, line) => sum + kg(line), 0),
            "kg"
          ),
        })),
      },
    ],
    tables: [
      {
        id: "plan",
        title: "Plan by destination",
        note: "Suggestions only. No production, transfer, order or reservation is created.",
        columns: PLAN_COLUMNS,
        rows: lines.map(planRow),
      },
      {
        id: "consolidated",
        title: "All destinations together",
        columns: PLAN_COLUMNS.filter((column) =>
          [
            "item",
            "label",
            "category",
            "stock",
            "factory",
            "free",
            "monthly",
            "allocated",
            "recommended",
            "kg",
          ].includes(column.id)
        ),
        rows: consolidated,
      },
      scheduleTable("daily", "Daily schedule", "Date", plan.days, (day) => day),
      scheduleTable("weekly", "Weekly schedule", "Week starting", plan.days, weekStart),
      scheduleTable("monthly", "Monthly schedule", "Month", plan.days, monthOf),
      {
        id: "mix",
        title: "Raw mix and other output",
        note: "Sorting one mix gives every category at once. Other output is what the same mix would also produce, from recent yields (estimated).",
        columns: [
          col("label", "Category"),
          col("wanted", "Wanted KG", "kg"),
          col("share", "Usual share %", "percent"),
          col("expected", "Expected KG", "kg"),
          col("extra", "Other output KG", "kg"),
        ],
        rows: mixRows.rows,
      },
      {
        id: "issues",
        title: "Items to check",
        note: "Items are matched by code only. Nothing is renamed or linked here.",
        columns: [col("company", "Company"), col("code", "Code"), col("name", "Item"), col("issue", "Problem")],
        rows: data.issues.slice(0, 1000).map((issue) => ({ ...issue })),
        truncated: data.issues.length > 1000,
      },
    ],
  });
  return {
    ...base,
    destinations,
    selected: data.companies.map((company) => company.id),
    choices: {
      companyIds: options.companyIds,
      demandDays: planning.demandDays,
      coverageDays: planning.coverageDays,
      safetyDays: planning.safetyDays,
      leadTimeDays: planning.leadTimeDays,
      capacityKgPerDay: planning.capacityKgPerDay,
      overrides: options.overrides,
    },
  };
}
