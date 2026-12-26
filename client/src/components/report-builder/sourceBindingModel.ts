import type { ReportAccountIdentity, ReportSourceId } from "@shared/reportBuilder/dataSources";
import type { ManualInputSelection } from "@shared/reportBuilder/manualInputs";
import type { TemplateBinding } from "@shared/reportBuilder/templateDefinition";
import { checkedBinding, makeAccountBinding, type MappingCatalog } from "./mappingModel";
import { reportBuilderText } from "@/i18n/catalog/report-builder";

export const datedSources = new Set<ReportSourceId>([
  "account-balances",
  "account-statement",
  "account-fx-closing",
  "posted-voucher-lines",
  "property-posted-payments",
  "supplier-partner-offloads",
  "manual-inputs",
]);
type AccountSourceId = "account-balances" | "account-statement" | "account-fx-closing";
type PeriodMode = TemplateBinding["period"]["mode"];
export type FxMode = "native" | "translated-usd";
export type ManualEntry = ManualInputSelection["entries"][number];

export function isAccountSource(source: ReportSourceId | ""): source is AccountSourceId {
  return source === "account-balances" || source === "account-statement" || source === "account-fx-closing";
}
export function bindingPeriod(source: ReportSourceId, mode: PeriodMode, from: string, asOf: string) {
  const start = from ? { from } : {};
  let period: TemplateBinding["period"];
  if (!datedSources.has(source)) period = { mode: "current" };
  else if (mode === "fixed") period = { mode: "fixed", asOf, ...start };
  else if (mode === "report-date") period = { mode, ...start };
  else if (mode === "current") period = { mode: "current" };
  else period = { mode };
  return period;
}
export function manualEntry(key: string, kind: ManualEntry["kind"], unit: string): ManualEntry {
  if (kind === "money") return { key, kind, currency: unit.toUpperCase() };
  return kind === "quantity" ? { key, kind, unit } : { key, kind };
}
function parseRecordIds(ids: string): number[] | undefined {
  if (!ids.trim()) return undefined;
  return ids.split(",").map((s) => {
    if (!/^\s*\d+\s*$/.test(s)) throw Error(reportBuilderText("report-builder.enterCommaSeparatedNumeric"));
    return Number(s);
  });
}

export interface SourceBindingInput {
  key: string;
  source: ReportSourceId;
  period: TemplateBinding["period"];
  catalog: MappingCatalog;
  templateId: string;
  companyIds: number[];
  members: ReportAccountIdentity[];
  fx: { mode: FxMode; currency: string; age: string };
  manualEntries: ManualEntry[];
  ids: string;
  allRecords: boolean;
  maxRows: string;
}
function accountSourceBinding(input: SourceBindingInput, source: AccountSourceId): TemplateBinding {
  const { fx } = input;
  const fxClosing =
    source === "account-fx-closing"
      ? fx.mode === "native"
        ? { mode: fx.mode, currency: fx.currency }
        : { mode: fx.mode, maxRateAgeDays: Number(fx.age) }
      : undefined;
  return makeAccountBinding(
    { key: input.key, source, members: input.members, period: input.period, fxClosing },
    input.catalog
  );
}
function manualSourceBinding(input: SourceBindingInput): TemplateBinding {
  const { key, source, companyIds, period, templateId, manualEntries } = input;
  return checkedBinding(
    {
      key,
      source,
      companyIds,
      period,
      maxRows: manualEntries.length,
      manualInputs: { templateId, entries: manualEntries },
    },
    input.catalog
  );
}
function recordSourceBinding(input: SourceBindingInput): TemplateBinding {
  const { key, source, companyIds, period } = input;
  const recordIds = parseRecordIds(input.ids);
  if (!recordIds && source === "intercompany-links")
    throw Error(reportBuilderText("report-builder.explicitLinkIdsRequired"));
  if (!recordIds && !input.allRecords) throw Error(reportBuilderText("report-builder.selectExplicitRecordIds"));
  return checkedBinding({ key, source, companyIds, period, recordIds, maxRows: Number(input.maxRows) }, input.catalog);
}
/** Builds one validated binding from the source mapping form; throws the form's user-facing errors. */
export function buildSourceBinding(input: SourceBindingInput): TemplateBinding {
  if (isAccountSource(input.source)) return accountSourceBinding(input, input.source);
  if (input.source === "manual-inputs") return manualSourceBinding(input);
  return recordSourceBinding(input);
}
