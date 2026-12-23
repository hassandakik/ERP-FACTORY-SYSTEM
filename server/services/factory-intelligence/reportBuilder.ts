/** Small constructors that keep every report in the shared payload shape. */
import type Decimal from "decimal.js";
import { intelligenceFeature, type IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { IntelligenceReport, ReportColumn, ReportKpi, ValueKind } from "@shared/factoryIntelligence/report";
import { type Amount, dec, out } from "./decimal";
import type { ReportContext } from "./reportContext";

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
