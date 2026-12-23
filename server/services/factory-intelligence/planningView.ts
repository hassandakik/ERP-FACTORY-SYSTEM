/** How a production plan is shown: figures, rows and tables. No figure is decided here. */
import { monthOf, weekStart } from "@shared/factoryIntelligence/calendar";
import type { PlannedDay } from "@shared/factoryIntelligence/planning";
import type { ReportChart, ReportKpi, ReportRow, ReportTable } from "@shared/factoryIntelligence/report";
import { dec } from "./decimal";
import type { DestinationData } from "./planningData";
import type { SizedPlan } from "./planningReport";
import { groupBy, planKey, PLAN_COLUMNS, scheduleTable } from "./planningTables";
import { cell, col, kpi } from "./reportBuilder";

type Line = SizedPlan["lines"][number];

function planRows({ byItem, companyName, kgPerHour, kg, lines }: SizedPlan): ReportRow[] {
  return lines.map((line): ReportRow => {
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
  });
}

function consolidatedRows({ byItem, kg, lines }: SizedPlan): ReportRow[] {
  return [...groupBy(lines, (line) => line.item)].map(([item, list]): ReportRow => {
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
}

export function destinationChart({ wanted, kg }: SizedPlan, data: DestinationData): ReportChart {
  return {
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
  };
}

export function planKpis(capacitySetting: number | null, sized: SizedPlan, rawKg: number | null): ReportKpi[] {
  const { wanted, lines, totalKg, capacity } = sized;
  return [
    kpi("bales", "Bales to produce", dec(wanted.reduce((sum, line) => sum + line.final, 0)), {
      kind: "bales",
      source: "estimated",
      note: "Target stock and open requirements, less stock, transit and free factory bales.",
      table: "plan",
    }),
    kpi("kg", "KG to produce", dec(totalKg), {
      kind: "kg",
      source: "estimated",
      note: "Suggested bales × average bale weight.",
      table: "plan",
    }),
    kpi("allocated", "Bales from factory stock", dec(lines.reduce((sum, line) => sum + line.allocated, 0)), {
      kind: "bales",
      source: "estimated",
      note: "Free factory bales set against these needs. Nothing is reserved.",
      table: "plan",
    }),
    kpi("days", "Working days needed", capacity > 0 ? dec(totalKg / capacity) : null, {
      kind: "days",
      source: "estimated",
      note: capacitySetting === null ? "At the recent average daily output." : "At the capacity in the settings.",
      table: "daily",
    }),
    kpi("raw", "Raw material needed", rawKg === null ? null : dec(rawKg), {
      kind: "kg",
      source: "estimated",
      note: "Enough mix for the category that is hardest to get, at the recent yield.",
      table: "mix",
    }),
    kpi("high", "High-priority lines", dec(wanted.filter((line) => line.priority === "High").length), {
      kind: "count",
      source: "estimated",
      note: "Stock ends before new production can arrive, or open orders are waiting.",
      table: "plan",
    }),
  ];
}

export function planTables(
  sized: SizedPlan,
  days: PlannedDay[],
  mixRows: ReportRow[],
  data: DestinationData
): ReportTable[] {
  return [
    {
      id: "plan",
      title: "Plan by destination",
      note: "Suggestions only. No production, transfer, order or reservation is created.",
      columns: PLAN_COLUMNS,
      rows: planRows(sized),
    },
    {
      id: "consolidated",
      title: "All destinations together",
      columns: PLAN_COLUMNS.filter((column) =>
        ["item", "label", "category", "stock", "factory", "free", "monthly", "allocated", "recommended", "kg"].includes(
          column.id
        )
      ),
      rows: consolidatedRows(sized),
    },
    scheduleTable("daily", "Daily schedule", "Date", days, (day) => day),
    scheduleTable("weekly", "Weekly schedule", "Week starting", days, weekStart),
    scheduleTable("monthly", "Monthly schedule", "Month", days, monthOf),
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
      rows: mixRows,
    },
    {
      id: "issues",
      title: "Items to check",
      note: "Items are matched by code only. Nothing is renamed or linked here.",
      columns: [col("company", "Company"), col("code", "Code"), col("name", "Item"), col("issue", "Problem")],
      rows: data.issues.slice(0, 1000).map((issue) => ({ ...issue })),
      truncated: data.issues.length > 1000,
    },
  ];
}
