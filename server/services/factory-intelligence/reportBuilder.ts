/** Small constructors that keep every report in the shared payload shape. */
import type Decimal from "decimal.js";
import { intelligenceFeature, type IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type {
  IntelligenceReport,
  ReportColumn,
  ReportKpi,
  ValueKind,
  ValueSource,
} from "@shared/factoryIntelligence/report";
import { type Amount, dec, out } from "./decimal";
import type { ReportContext } from "./reportContext";

const PLACES: Partial<Record<ValueKind, number>> = { rate: 4, kg: 3, bales: 0, count: 0 };

export function cell(value: Amount | number, kind: ValueKind): number | null {
  return out(typeof value === "number" ? dec(value) : value, PLACES[kind] ?? 2);
}

type KpiExtra = Partial<Pick<ReportKpi, "tone" | "table" | "href">> & { previous?: Amount | number };

export function kpi(
  id: string,
  label: string,
  value: Amount | number,
  kind: ValueKind,
  source: ValueSource,
  note: string,
  extra: KpiExtra = {}
): ReportKpi {
  const { previous, ...rest } = extra;
  return {
    id,
    label,
    value: cell(value, kind),
    kind,
    source,
    note,
    ...(previous === undefined ? {} : { previous: cell(previous, kind) }),
    ...rest,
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

export function report(
  context: ReportContext,
  feature: IntelligenceFeatureKey,
  parts: Pick<IntelligenceReport, "kpis" | "charts" | "tables"> & { previous?: { from: string; to: string } }
): IntelligenceReport {
  const { previous, ...content } = parts;
  return {
    feature,
    title: intelligenceFeature(feature).label,
    period: {
      from: context.from,
      to: context.to,
      ...(previous ? { previousFrom: previous.from, previousTo: previous.to } : {}),
    },
    timezone: context.timezone,
    currency: "USD",
    generatedAt: new Date().toISOString(),
    costsHidden: !context.costs || !context.selling,
    warnings: [...context.warnings.values()],
    ...content,
  };
}
