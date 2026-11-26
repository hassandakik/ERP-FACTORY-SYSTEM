import { STATEMENT_DERIVED_COLUMNS, type StatementConfig } from "@shared/reportBuilder/statementConfig";
import type { ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
function fail(message: string): never {
  throw new WorksheetLayoutError("INVALID_FIELD", message);
}
function day(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fail("Invalid statement date");
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    return fail("Invalid statement calendar date");
  return value;
}
function currentRows(
  datasets: ReadonlyMap<string, ReportSourceResult>,
  key: string | undefined,
  source: string,
  companyId: number
): readonly ReportSourceRow[] {
  if (!key) return [];
  const data = datasets.get(key);
  if (
    !data ||
    data.source !== source ||
    data.basis !== "current-state" ||
    data.from ||
    data.asOf ||
    data.companyIds.length !== 1 ||
    data.companyIds[0] !== companyId ||
    data.rows.some((row) => row.companyId !== companyId)
  )
    return fail("Statement enrichment requires authorized matching company data");
  return data.rows;
}
type StatementMapping = StatementConfig["mappings"][number];
interface StatementEnrichment {
  readonly config: StatementConfig;
  readonly mappings: ReadonlyMap<number, StatementMapping>;
  readonly containerMap: ReadonlyMap<number, ReportSourceRow>;
  readonly dueMap: ReadonlyMap<number, string>;
}

function mappedContainer(mapping: StatementMapping | undefined, containerMap: ReadonlyMap<number, ReportSourceRow>) {
  const c = mapping?.containerId === undefined ? undefined : containerMap.get(mapping.containerId);
  if (mapping?.containerId !== undefined && !c) return fail("Mapped container unavailable");
  return c;
}

/** A stored override wins; otherwise reviewed transport terms run from the offload date. */
function statementDueDate(
  entryId: number | undefined,
  mapping: StatementMapping | undefined,
  offload: string | null,
  ctx: StatementEnrichment
) {
  const due = entryId === undefined ? null : (ctx.dueMap.get(entryId) ?? null);
  if (due) return { due, dueBasis: "stored-override-at-capture" };
  const terms = ctx.config.paymentTermsDays;
  if (offload && terms !== undefined && mapping?.classification === "transport-charge") {
    const d = new Date(offload + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + terms);
    return { due: day(d.toISOString().slice(0, 10)), dueBasis: "reviewed-terms-from-offload" };
  }
  return { due, dueBasis: null };
}

function classificationFields(row: ReportSourceRow, mapping: StatementMapping | undefined) {
  if (row.rowKind !== "posted") return { classification: null, mappingBasis: null };
  return {
    classification: mapping?.classification ?? "unclassified",
    mappingBasis: mapping ? "reviewed-report-mapping" : "unclassified",
  };
}

function enrichStatementRow(row: ReportSourceRow, ctx: StatementEnrichment): ReportSourceRow {
  const entryId = typeof row.entryId === "number" ? row.entryId : undefined;
  const mapping = entryId === undefined ? undefined : ctx.mappings.get(entryId);
  if (row.rowKind === "posted" && ctx.config.requireClassification && !mapping)
    return fail("Posted entry needs reviewed classification");
  const c = mappedContainer(mapping, ctx.containerMap);
  const offload = c?.offloadDate == null ? null : day(c.offloadDate);
  const { due, dueBasis } = statementDueDate(entryId, mapping, offload, ctx);
  const { classification, mappingBasis } = classificationFields(row, mapping);
  return {
    ...row,
    containerId: c?.recordId ?? null,
    containerNumber: c?.containerNumber ?? null,
    numberPlate: c?.numberPlate ?? null,
    offloadDate: offload,
    dueDate: due,
    dueDateBasis: dueBasis,
    classification,
    mappingBasis,
  };
}

export function enrichStatementDataset(
  base: ReportSourceResult,
  config: StatementConfig,
  datasets: ReadonlyMap<string, ReportSourceResult>
): ReportSourceResult {
  if (base.source !== "account-statement" || base.companyIds.length !== 1)
    return fail("Statement enrichment requires one canonical statement");
  const company = base.companyIds[0];
  const containers = currentRows(datasets, config.containerBindingKey, "erp-containers", company);
  const overrides = currentRows(datasets, config.dueDateBindingKey, "transporter-due-dates", company);
  const containerMap = new Map(containers.map((c) => [c.recordId, c]));
  const dueMap = new Map<number, string>();
  const posted = new Set(base.rows.filter((r) => r.rowKind === "posted").map((r) => r.entryId));
  const mappings = new Map(config.mappings.map((m) => [m.entryId, m]));
  if (mappings.size !== config.mappings.length || containerMap.size !== containers.length)
    return fail("Duplicate statement mapping");
  for (const row of overrides) {
    if (typeof row.voucherEntryId !== "number" || !posted.has(row.voucherEntryId)) continue;
    if (dueMap.has(row.voucherEntryId)) return fail("Ambiguous due-date override");
    dueMap.set(row.voucherEntryId, day(row.dueDate));
  }
  const ctx: StatementEnrichment = { config, mappings, containerMap, dueMap };
  const rows = base.rows.map((row) => enrichStatementRow(row, ctx));
  return { ...base, columns: [...base.columns, ...STATEMENT_DERIVED_COLUMNS], rows };
}
