/** Builds the simulated figures from an unrounded baseline. Nothing here is sent anywhere but a saved scenario. */
import type Decimal from "decimal.js";
import {
  type PriceChange,
  type BreakEvenPoint,
  breakEvenScenario,
  EMPTY_SIMULATION,
  priceChanges,
  simulate,
  simulateRow,
  type SimulatorBaseline,
  type SimulatorInputs,
  type SimulatorTotals,
} from "@shared/factoryIntelligence/breakEven";
import type {
  ReportCell,
  ReportColumn,
  ReportKpi,
  ReportRow,
  ReportTable,
  ValueKind,
} from "@shared/factoryIntelligence/report";
import type { BreakEvenScenario, SavedScenario } from "@shared/factoryIntelligence/requests";

type Translate = (key: SimulatorText) => string;
export type SimulatorText =
  | "current"
  | "simulated"
  | "difference"
  | "value"
  | "cost"
  | "profit"
  | "margin"
  | "profitKg"
  | "breakEvenKg"
  | "scenario"
  | "results"
  | "items"
  | "item"
  | "category"
  | "grade"
  | "destination"
  | "bales"
  | "newBales"
  | "price"
  | "newPrice"
  | "newValue"
  | "note"
  | "fixed"
  | "valueKg"
  | "variableKg"
  | "contribution"
  | "breakEvenBales"
  | "achievement"
  | "scenarios";

const num = (value: Decimal | null | undefined, places = 2): number | null =>
  value === null || value === undefined ? null : value.toDecimalPlaces(places).toNumber();
const PLACES: Partial<Record<ValueKind, number>> = { rate: 4, kg: 3, bales: 0 };

const METRICS = [
  { id: "value", kind: "money", text: "value", read: (totals: SimulatorTotals) => totals.value },
  { id: "cost", kind: "money", text: "cost", read: (totals: SimulatorTotals) => totals.cost },
  { id: "profit", kind: "money", text: "profit", read: (totals: SimulatorTotals) => totals.profit },
  { id: "margin", kind: "percent", text: "margin", read: (totals: SimulatorTotals) => totals.marginPercent },
  { id: "profit_kg", kind: "rate", text: "profitKg", read: (totals: SimulatorTotals) => totals.profitPerKg },
  { id: "break_even", kind: "kg", text: "breakEvenKg", read: (totals: SimulatorTotals) => totals.breakEvenKg },
] as const;

const metricRow = (
  key: string,
  label: string,
  read: (metric: (typeof METRICS)[number]) => Decimal | null
): ReportRow => ({
  key,
  label,
  ...Object.fromEntries(METRICS.map((metric) => [metric.id, num(read(metric), PLACES[metric.kind] ?? 2)])),
});

const itemName = ({ label, item }: SimulatorBaseline["rows"][number]) =>
  label === item ? label : label.concat(" (", item, ")");

function itemTable(baseline: SimulatorBaseline, changes: readonly PriceChange[], text: Translate): ReportTable {
  return {
    id: "items",
    title: text("items"),
    columns: [
      { id: "label", label: text("item"), kind: "text" },
      { id: "category", label: text("category"), kind: "text" },
      { id: "grade", label: text("grade"), kind: "text" },
      { id: "destination", label: text("destination"), kind: "text" },
      { id: "bales", label: text("bales"), kind: "bales" },
      { id: "new_bales", label: text("newBales"), kind: "days", optional: true },
      { id: "price", label: text("price"), kind: "money" },
      { id: "new_price", label: text("newPrice"), kind: "money" },
      { id: "value", label: text("value"), kind: "money" },
      { id: "new_value", label: text("newValue"), kind: "money" },
      { id: "difference", label: text("difference"), kind: "money" },
    ],
    rows: baseline.rows.map((row, index): ReportRow => {
      const result = simulateRow(row, changes);
      const before = simulateRow(row, []);
      return {
        key: index,
        label: itemName(row),
        category: row.category,
        grade: row.grade,
        destination: row.destination,
        bales: row.bales,
        new_bales: num(result.bales, 1),
        price: num(before.price),
        new_price: num(result.price),
        value: num(before.value),
        new_value: num(result.value),
        difference: before.value === null || result.value === null ? null : num(result.value.minus(before.value)),
      };
    }),
  };
}

export function simulatorTables(
  baseline: SimulatorBaseline,
  inputs: SimulatorInputs,
  compared: readonly SavedScenario<SimulatorInputs>[],
  text: Translate
): { kpis: ReportKpi[]; tables: ReportTable[]; current: SimulatorTotals; next: SimulatorTotals } {
  const current = simulate(baseline, EMPTY_SIMULATION);
  const next = simulate(baseline, inputs);
  const difference = (metric: (typeof METRICS)[number]) => {
    const [before, after] = [metric.read(current), metric.read(next)];
    return before === null || after === null ? null : after.minus(before);
  };
  const kpis = METRICS.map((metric): ReportKpi => ({
    id: metric.id,
    label: text(metric.text),
    value: num(metric.read(next), PLACES[metric.kind] ?? 2),
    previous: num(metric.read(current), PLACES[metric.kind] ?? 2),
    kind: metric.kind,
    source: "simulated",
    note: text("note"),
    table: "results",
  }));
  const results: ReportTable = {
    id: "results",
    title: text("results"),
    columns: [
      { id: "label", label: text("scenario"), kind: "text" },
      ...METRICS.map((metric): ReportColumn => ({ id: metric.id, label: text(metric.text), kind: metric.kind })),
    ],
    rows: [
      metricRow("current", text("current"), (metric) => metric.read(current)),
      metricRow("simulated", text("simulated"), (metric) => metric.read(next)),
      metricRow("difference", text("difference"), difference),
      ...compared.map((scenario) => {
        const totals = simulate(baseline, { ...EMPTY_SIMULATION, ...scenario.payload });
        return metricRow(`scenario-${scenario.id}`, scenario.name, (metric) => metric.read(totals));
      }),
    ],
  };
  return { kpis, tables: [results, itemTable(baseline, priceChanges(inputs), text)], current, next };
}

/** Fixed cost, value and variable cost moved by a percentage, next to the current break-even and saved scenarios. */
export function breakEvenTable(
  point: BreakEvenPoint,
  inputs: BreakEvenScenario,
  compared: readonly SavedScenario<BreakEvenScenario>[],
  text: Translate
): ReportTable {
  const row = (key: string, label: string, change: BreakEvenScenario): ReportRow => {
    const result = breakEvenScenario(point, change);
    const moved = (value: number | null, percent: number): ReportCell =>
      value === null ? null : Number((value * (1 + percent / 100)).toFixed(4));
    return {
      key,
      label,
      fixed: moved(point.fixedCost, change.fixedPercent),
      value_kg: moved(point.valuePerKg, change.valuePercent),
      variable_kg: moved(point.variablePerKg, change.variablePercent),
      contribution: num(result.contributionPerKg, 4),
      break_even: num(result.breakEvenKg, 3),
      bales: num(result.breakEvenBales, 0),
      achievement: num(result.achievementPercent),
    };
  };
  const none = { fixedPercent: 0, valuePercent: 0, variablePercent: 0 };
  return {
    id: "scenarios",
    title: text("scenarios"),
    columns: [
      { id: "label", label: text("scenario"), kind: "text" },
      { id: "fixed", label: text("fixed"), kind: "money" },
      { id: "value_kg", label: text("valueKg"), kind: "rate" },
      { id: "variable_kg", label: text("variableKg"), kind: "rate" },
      { id: "contribution", label: text("contribution"), kind: "rate" },
      { id: "break_even", label: text("breakEvenKg"), kind: "kg" },
      { id: "bales", label: text("breakEvenBales"), kind: "bales" },
      { id: "achievement", label: text("achievement"), kind: "percent" },
    ],
    rows: [
      row("current", text("current"), none),
      row("simulated", text("simulated"), inputs),
      ...compared.map((scenario) => row(`scenario-${scenario.id}`, scenario.name, scenario.payload)),
    ],
  };
}
