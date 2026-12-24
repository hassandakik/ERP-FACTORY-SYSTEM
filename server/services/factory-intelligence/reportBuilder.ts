/** Small constructors that keep every report in the shared payload shape. */
import type Decimal from "decimal.js";
import { intelligenceFeature, type IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type {
  IntelligenceReport,
  ReportChart,
  ReportColumn,
  ReportHeadline,
  ReportKpi,
  ReportRow,
  ReportTable,
  ValueKind,
} from "@shared/factoryIntelligence/report";
import { UNASSIGNED } from "./baleSql";
import { expensesConfigured } from "./expenseSetup";
import { type Amount, dec, out } from "./decimal";
import { comparisonName, type ReportContext } from "./reportContext";

const PLACES: Partial<Record<ValueKind, number>> = { rate: 4, kg: 3, bales: 0, count: 0 };

export function cell(value: Amount | number, kind: ValueKind): number | null {
  return out(typeof value === "number" ? dec(value) : value, PLACES[kind] ?? 2);
}

type KpiParts = Pick<ReportKpi, "kind" | "source" | "note"> &
  Partial<Pick<ReportKpi, "tone" | "table" | "href">> & { previous?: Amount | number };

export function kpi(id: string, label: string, value: Amount | number, parts: KpiParts): ReportKpi {
  const { previous, ...rest } = parts;
  return {
    id,
    label,
    value: cell(value, parts.kind),
    ...rest,
    ...(previous === undefined ? {} : { previous: cell(previous, parts.kind) }),
  };
}

export function textKpi(id: string, label: string, value: string | null, note: string, tone?: ReportKpi["tone"]) {
  return { id, label, value, kind: "text" as const, source: "estimated" as const, note, ...(tone ? { tone } : {}) };
}

export function col(id: string, label: string, kind: ValueKind = "text", extra: Partial<ReportColumn> = {}) {
  return { id, label, kind, ...extra };
}

export const profitTone = (value: Decimal | null): ReportKpi["tone"] =>
  value === null ? undefined : value.isNegative() ? "bad" : "good";

/** Largest first and without empty lines, as horizontal bars. */
export function rankChart(id: string, title: string, kind: ValueKind, field: string, rows: ReportRow[]): ReportChart {
  const amount = (row: ReportRow) => Number(row[field] ?? 0);
  return {
    id,
    title,
    type: "rank",
    kind,
    labelKey: "label",
    series: [{ key: field, label: title }],
    rows: rows
      .filter((row) => amount(row) > 0)
      .sort((a, b) => amount(b) - amount(a))
      .slice(0, 10)
      .map((row) => ({ key: row.key, label: row.label, [field]: row[field] })),
  };
}

/** The figures shown large next to the headline; the headline itself is not repeated. */
const PRIMARY: Record<IntelligenceFeatureKey, readonly string[]> = {
  "owner-dashboard": ["achievement", "profit", "break_even", "labor"],
  "live-profit": ["bales", "kg", "value", "material", "profit", "profit_kg"],
  "break-even": ["achievement", "remaining_kg", "reach_time", "above"],
  "expected-actual": ["achievement", "variance", "forecast", "pressing"],
  "price-simulator": [],
  "labor-cost": ["total", "kg_person", "kg_hour", "value_share"],
  "stock-aging": ["bales", "age", "over180", "cost"],
  "dead-stock": ["dead_items", "dead_cost", "at_risk", "slow"],
  "production-planning": ["kg", "days", "raw", "high"],
  "balance-control": ["unexplained", "reconciled", "warnings", "insufficient", "problems"],
};

const BREAKDOWNS = new Set([
  "category",
  "grade",
  "batch",
  "machine",
  "worker",
  "department",
  "destination",
  "supplier",
  "location",
]);
const NOTHING = new Set([UNASSIGNED, "Supplier not recorded", "Not allocated yet", "No destination", "No location"]);
const says = (rows: readonly ReportRow[]) => rows.some((row) => !NOTHING.has(String(row.label ?? row.key)));

const TIME = new Set(["day", "week", "month"]);

/** A breakdown whose only line is "not recorded" repeats the total, so it is named instead of shown. */
function withoutEmptyBreakdowns({ from, to }: ReportContext, charts: ReportChart[], tables: ReportTable[]) {
  // One day has nothing to compare by day, week or month.
  const useful = tables.filter((table) => from !== to || !TIME.has(table.id) || table.rows.length > 1);
  const empty = useful.filter((table) => BREAKDOWNS.has(table.id) && !says(table.rows) &&
    !(table.id === "destination" && table.rows.some((row) => Number(row.containers) > 0)));
  return {
    charts: charts.filter((chart) => chart.type !== "rank" || (says(chart.rows) && chart.rows.length > 1)),
    tables: useful.filter((table) => !empty.includes(table)),
    ...(empty.length > 0 ? { notRecorded: empty.map((table) => table.columns[0].label.toLowerCase()) } : {}),
  };
}

const SHOWS_EXPENSES = new Set<IntelligenceFeatureKey>(["live-profit", "break-even", "price-simulator"]);

export function report(
  context: ReportContext,
  feature: IntelligenceFeatureKey,
  parts: Pick<IntelligenceReport, "kpis" | "charts" | "tables"> & {
    previous?: { from: string; to: string };
    headline?: ReportHeadline;
  }
): IntelligenceReport {
  const { previous, headline, kpis, charts, tables } = parts;
  const primary = new Set(PRIMARY[feature]);
  const shows =
    SHOWS_EXPENSES.has(feature) ||
    (feature === "owner-dashboard" && (context.switches["live-profit"] || context.switches["break-even"]));
  return {
    feature,
    title: intelligenceFeature(feature).label,
    period: {
      from: context.from,
      to: context.to,
      ...(previous
        ? { previousFrom: previous.from, previousTo: previous.to, comparison: comparisonName(context, previous) }
        : {}),
    },
    timezone: context.timezone,
    currency: "USD",
    generatedAt: new Date().toISOString(),
    costsHidden: !context.costs || !context.selling,
    warnings: [...context.warnings.values()],
    ...(headline ? { headline } : {}),
    ...(shows && context.costs && !expensesConfigured(context.config) ? { setup: "expenses" as const } : {}),
    kpis: kpis.map((entry) => (primary.has(entry.id) ? { ...entry, primary: true } : entry)),
    ...withoutEmptyBreakdowns(context, charts, tables),
  };
}
