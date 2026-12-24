/** Factory Reconciliation: movements against stored balances and counts. A difference is shown, never corrected. */
import type Decimal from "decimal.js";
import type { IntelligenceReport, ReportKpi, ReportRow, ReportTable } from "@shared/factoryIntelligence/report";
import { dec, known, minus, ZERO, spoken } from "./decimal";
import { countChecks } from "./integrityChecks";
import { visibleChecks } from "./integrityCatalog";
import { cell, col, kpi, report } from "./reportBuilder";
import { reconciliationHeadline } from "./headlines";
import { dayBefore, observationOn } from "./reconciliationFlows";
import { type ReportContext, warn } from "./reportContext";
import {
  type ReconciliationStatus,
  type SummaryLine,
  rawExpected,
  finishedExpected,
  loadSummary,
} from "./reconciliationSummary";

const ICON: Record<ReconciliationStatus, string> = {
  Reconciled: "🟢",
  Warning: "🟡",
  Unexplained: "🔴",
  "Insufficient information": "⚪",
};

function kindOf(line: SummaryLine, status: ReconciliationStatus): string {
  if (status === "Reconciled") return "None";
  if (status === "Unexplained") return "Actual discrepancy";
  if (line.explained) return line.explained;
  return line.actual === null ? "Independent verification unavailable" : "Internal consistency check";
}

function flowTable(id: string, title: string, unit: "kg" | "mixed", rows: ReportRow[], note: string): ReportTable {
  return {
    id,
    title,
    note,
    columns: [
      col("label", "Line"),
      ...(unit === "mixed" ? [col("bales", "Bales", "bales")] : []),
      col("kg", "KG", "kg"),
    ],
    rows,
  };
}

const LINK: Record<string, string> = {
  raw: "raw",
  production: "production",
  bales: "finished",
  finished_kg: "finished",
};

type Summary = Awaited<ReturnType<typeof loadSummary>>;

function statusKpis(lines: Summary["lines"], counts: ReadonlyMap<string, number>): ReportKpi[] {
  const of = (status: ReconciliationStatus) => lines.filter((entry) => entry.status === status).length;
  const problems = [...counts.values()].reduce((sum, count) => sum + count, 0);
  return [
    kpi("reconciled", "Reconciled", dec(of("Reconciled")), {
      kind: "count",
      source: "recorded",
      note: "Lines where a separate record agrees within the tolerance.",
      table: "summary",
    }),
    kpi("unexplained", "Unexplained", dec(of("Unexplained")), {
      kind: "count",
      source: "recorded",
      note: "Lines where a separate record disagrees.",
      tone: of("Unexplained") > 0 ? "bad" : "good",
      table: "summary",
    }),
    kpi("warnings", "Warnings", dec(of("Warning")), {
      kind: "count",
      source: "recorded",
      note: "Differences caused by dates or valuation methods.",
      tone: of("Warning") > 0 ? "warn" : undefined,
      table: "summary",
    }),
    kpi("insufficient", "Not verifiable", dec(of("Insufficient information")), {
      kind: "count",
      source: "recorded",
      note: "Lines with no independent record. Enter a count to verify them.",
      table: "summary",
    }),
    kpi("problems", "Records to check", dec(problems), {
      kind: "count",
      source: "recorded",
      note: "Rows found by the data checks below.",
      tone: problems > 0 ? "warn" : "good",
      table: "checks",
    }),
  ];
}

/** The three physical flows, step by step from opening to closing. */
function flowTables(context: ReportContext, inputs: Summary["inputs"], lines: Summary["lines"]): ReportTable[] {
  const { raw, material, finished, finishedKg, observations } = inputs;
  const kgRow = (label: string, kg: Decimal, balesCount?: number): ReportRow => ({
    label,
    kg: cell(kg, "kg"),
    ...(balesCount === undefined ? {} : { bales: balesCount }),
  });
  const production = lines.find((entry) => entry.line.id === "production");
  const rawLine = lines.find((entry) => entry.line.id === "raw");
  const difference = (entry: typeof production) =>
    entry ? (minus(entry.line.actual, entry.line.expected) ?? ZERO) : ZERO;
  const expected = finishedExpected(finished);
  return [
    flowTable(
      "raw",
      "Raw material",
      "kg",
      [
        kgRow("Opening", raw.openingKg),
        kgRow("Received", raw.receivedKg),
        kgRow("Added or returned", raw.returnsKg),
        kgRow("Introduced to mix batches", raw.introducedKg.negated()),
        kgRow("Other deductions", raw.otherOutKg.negated()),
        kgRow("Expected closing", rawExpected(raw)),
        ...(rawLine?.line.actual
          ? [kgRow("Actual closing", rawLine.line.actual), kgRow("Difference", difference(rawLine))]
          : []),
      ],
      "Dated receipts, adjustments and mix sources."
    ),
    flowTable(
      "production",
      "Production KG",
      "kg",
      [
        kgRow(
          "Opening Balance on Table",
          known(observationOn(observations, "table_balance", dayBefore(context.from))?.quantityKg ?? null) ??
            material.openingTableKg
        ),
        kgRow("Raw material introduced", material.introducedKg),
        kgRow("Finished bales", finishedKg.negated()),
        kgRow("Recorded waste", material.wasteKg.negated()),
        kgRow("Expected closing", production?.line.expected ?? ZERO),
        kgRow(
          production?.line.independent ? "Counted closing" : "Balance on Table in the system",
          production?.line.actual ?? ZERO
        ),
        kgRow("Difference", difference(production)),
      ],
      "The system's Balance on Table does not deduct recorded waste, so a difference equal to the waste is normal until the table is weighed."
    ),
    flowTable(
      "finished",
      "Finished bales",
      "mixed",
      [
        kgRow("Opening", finished.opening.kg, finished.opening.bales),
        kgRow("Produced", finished.produced.kg, finished.produced.bales),
        kgRow("Sold and dispatched", finished.sold.kg.negated(), -finished.sold.bales),
        kgRow("Waste dispatch", finished.waste.kg.negated(), -finished.waste.bales),
        kgRow("Removed or repacked", finished.other.kg.negated(), -finished.other.bales),
        kgRow("Expected closing", expected.kg, expected.bales.toNumber()),
        ...(finished.stored ? [kgRow("Stock by bale status", finished.stored.kg, finished.stored.bales)] : []),
      ],
      "A returned bale counts as in stock again from its first production date."
    ),
  ];
}

function summaryTable(lines: Summary["lines"]): ReportTable {
  return {
    id: "summary",
    title: "Reconciliation summary",
    note: "Difference is actual less expected and is always shown in full, whatever the tolerance.",
    columns: [
      col("label", "Line"),
      col("unit", "Unit"),
      { ...col("expected", "Expected", "rate"), unitKey: "unit" },
      { ...col("actual", "Actual", "rate"), unitKey: "unit" },
      { ...col("difference", "Difference", "rate"), unitKey: "unit" },
      col("status", "Status"),
      col("type", "Type of difference"),
      col("basis", "Compared with"),
    ],
    rows: lines.map(({ line, status }) => ({
      key: line.id,
      label: line.label,
      unit: line.unit === "money" ? "USD" : line.unit === "kg" ? "KG" : "Bales",
      expected: cell(line.expected, line.unit),
      actual: cell(line.actual, line.unit),
      difference: cell(minus(line.actual, line.expected), line.unit),
      status: `${ICON[status]} ${status}`,
      type: kindOf(line, status),
      basis: line.basis,
      table: LINK[line.id] ?? "checks",
    })),
  };
}

function countsTable(context: ReportContext, observations: Summary["inputs"]["observations"]): ReportTable {
  return {
    id: "observations",
    title: "Counts entered by owners",
    note: "Counts are evidence for this page only. They never change stock.",
    columns: [
      col("day", "Date", "date"),
      col("subject", "Subject"),
      col("kg", "KG", "kg"),
      col("bales", "Bales", "bales"),
      ...(context.costs ? [col("value", "Value", "money")] : []),
      col("note", "Note"),
      col("by", "Entered by"),
    ],
    rows: observations.map((row) => ({
      id: row.id,
      day: row.observedOn,
      subject:
        { raw_material: "Raw material", table_balance: "Balance on Table", finished_stock: "Finished stock" }[
          row.subject
        ] ?? row.subject,
      kg: cell(known(row.quantityKg), "kg"),
      bales: row.bales,
      ...(context.costs ? { value: cell(known(row.value), "money") } : {}),
      note: row.note,
      by: row.createdByName,
    })),
  };
}

export async function reconciliationReport(context: ReportContext): Promise<IntelligenceReport> {
  const { inputs, bales, lines, unposted } = await loadSummary(context);
  const counts = await countChecks(context);
  const { raw, observations } = inputs;
  if (context.to < context.today)
    warn(
      context,
      "historical_reconciliation",
      "Stored balances have no history, so past dates are verified only by the counts entered for them.",
      "info"
    );
  if (bales.uncosted > 0 && context.costs)
    warn(
      context,
      "stock_cost_missing",
      `${spoken(bales.uncosted)} bales in stock have no cost and are left out of the cost comparison.`
    );
  if (raw.openingKg.isNegative())
    warn(
      context,
      "raw_opening_negative",
      "Dated records use more raw material than they received before this period.",
      "critical"
    );
  const of = (status: string) => lines.filter((entry) => entry.status === status).length;
  return report(context, "balance-control", {
    headline: reconciliationHeadline({
      unexplained: of("Unexplained"),
      agree: of("Reconciled"),
      open: of("Insufficient information"),
      problems: visibleChecks(context).reduce((sum, check) => sum + (counts.get(check.id) ?? 0), 0),
    }),
    kpis: statusKpis(lines, counts),
    charts: [],
    tables: [
      summaryTable(lines),
      {
        id: "checks",
        title: "Data checks",
        note: "Open a check to see each bale, batch or order, the likely cause and where to look. Nothing is corrected automatically.",
        columns: [
          col("label", "Check"),
          col("count", "Records", "count"),
          col("severity", "Severity"),
          col("cause", "Likely cause"),
          col("action", "What to do"),
        ],
        rows: visibleChecks(context).map((check) => ({
          key: check.id,
          label: check.label,
          count: counts.get(check.id) ?? 0,
          severity:
            (counts.get(check.id) ?? 0) === 0
              ? "OK"
              : { info: "Info", warning: "Warning", critical: "Critical" }[check.severity],
          cause: check.cause,
          action: check.action,
        })),
        detail: { check: "key" },
      },
      ...flowTables(context, inputs, lines),
      ...(context.costs
        ? [
            {
              id: "unposted",
              title: "Factory invoices without a ledger journal",
              columns: [col("detail", "Invoice")],
              rows: unposted,
            },
          ]
        : []),
      countsTable(context, observations),
    ],
  });
}
