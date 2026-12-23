/** The one payload shape every Factory intelligence report returns, so pages, exports and drill-downs agree. */
import type { BreakEvenPoint, SimulatorBaseline } from "./breakEven";
import type { IntelligenceFeatureKey } from "./features";
import type { PlanningScenario } from "./requests";

/** recorded = stored business data; estimated = uses an assumption or allocation; simulated = a what-if result. */
export type ValueSource = "recorded" | "estimated" | "simulated";
export type ValueKind = "money" | "rate" | "kg" | "bales" | "count" | "percent" | "hours" | "days" | "text" | "date";
export type Severity = "info" | "warning" | "critical";
export type ReportCell = string | number | boolean | null;
export type ReportRow = Record<string, ReportCell>;

export type Tone = "good" | "bad" | "warn";

/** What the page says first: one figure and one sentence, with the way still to go when there is a goal. */
export interface ReportHeadline {
  tone?: Tone;
  label: string;
  value: ReportCell;
  kind: ValueKind;
  text: string;
  progress?: { label: string; value: number; goal: number; kind: ValueKind };
}

export interface ReportWarning {
  code: string;
  severity: Severity;
  message: string;
}

export interface ReportKpi {
  id: string;
  label: string;
  value: ReportCell;
  kind: ValueKind;
  source: ValueSource;
  /** How the value is calculated. */
  note: string;
  previous?: ReportCell;
  tone?: Tone;
  /** One of the few figures shown large; the rest are listed small. */
  primary?: boolean;
  /** Id of the table on the same report, or a page, that shows what is behind the number. */
  table?: string;
  href?: string;
}

export interface ReportColumn {
  id: string;
  label: string;
  kind: ValueKind;
  /** Hidden until the user picks it in the column list. */
  optional?: boolean;
  /** A key in the row holding a Factory URL for the cell. */
  hrefKey?: string;
  /** A key in the row holding USD, KG or Bales, where each row has its own unit. */
  unitKey?: string;
}

const UNIT_KINDS: Partial<Record<string, ValueKind>> = { USD: "money", KG: "kg", Bales: "bales" };
/** How to show one cell: the column's kind, or the row's own unit. */
export function cellKind(column: ReportColumn, row: ReportRow): ValueKind {
  return (column.unitKey && UNIT_KINDS[String(row[column.unitKey])]) || column.kind;
}

export interface ReportTable {
  id: string;
  title: string;
  note?: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  total?: ReportRow;
  /** Rows open the underlying bales, filtered by these row fields (detail filter → row key). */
  detail?: Record<string, string>;
  /** Rows were cut; the full list is in the paged detail view. */
  truncated?: boolean;
}

export interface ReportChart {
  id: string;
  title: string;
  /** rank = largest first, as horizontal bars. */
  type: "bar" | "line" | "progress" | "rank";
  kind: ValueKind;
  labelKey: string;
  series: { key: string; label: string }[];
  rows: ReportRow[];
}

export interface IntelligenceReport {
  feature: IntelligenceFeatureKey;
  title: string;
  period: { from: string | null; to: string; previousFrom?: string; previousTo?: string; comparison?: string };
  headline?: ReportHeadline;
  /** Factory expenses are in none of the costs until their accounts are chosen. */
  setup?: "expenses";
  /** Breakdowns left out because nothing in the period is recorded for them. */
  notRecorded?: string[];
  timezone: string;
  currency: string;
  generatedAt: string;
  costsHidden: boolean;
  warnings: ReportWarning[];
  kpis: ReportKpi[];
  charts: ReportChart[];
  tables: ReportTable[];
}

export interface OwnerAlert {
  id: string;
  severity: Severity;
  title: string;
  explanation: string;
  date: string;
  href: string;
}

export interface OwnerDashboardReport extends IntelligenceReport {
  alerts: OwnerAlert[];
}

export interface BreakEvenReport extends IntelligenceReport {
  point: BreakEvenPoint;
}

export interface SimulatorReport extends IntelligenceReport {
  baseline: SimulatorBaseline;
  destinations: string[];
}

export interface PlanningReport extends IntelligenceReport {
  /** Companies this reader may plan for, and the ones in this plan. */
  destinations: { id: number; name: string }[];
  selected: number[];
  /** The rules this plan was calculated with. */
  choices: PlanningScenario;
}

export interface DetailPage {
  columns: ReportColumn[];
  rows: ReportRow[];
  total: number;
  page: number;
  pageSize: number;
}
