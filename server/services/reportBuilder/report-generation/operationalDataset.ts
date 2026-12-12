import type { ReportCellValue, ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { isLogisticsSource, operationalColumns, type OperationalConfig } from "@shared/reportBuilder/operationalConfig";
import type { TemplateBinding, TemplateTable } from "@shared/reportBuilder/templateDefinition";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { deriveLogisticsRow } from "./operationalDerivations";
import { allocateDutyEstimate } from "./dutyAllocation";

type DutyConfig = Extract<OperationalConfig, { mode: "duties" }>;

/** Rows and identities gathered across every logistics binding of one operational section. */
interface OperationalCohort {
  sources: Set<string>;
  physical: Set<string>;
  rows: ReportSourceRow[];
  companies: Set<number>;
}

const fail = (message: string): never => {
  throw new WorksheetLayoutError("INVALID_FIELD", message);
};
const sameSet = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((id) => b.includes(id));
const isBlank = (value: ReportCellValue | undefined) => value === null || value === undefined || value === "";

function isCurrentLogisticsData(data: ReportSourceResult): boolean {
  return isLogisticsSource(data.source) && data.basis === "current-state" && !data.from && !data.asOf;
}

function requireLogisticsData(
  binding: TemplateBinding | undefined,
  data: ReportSourceResult | undefined,
  base: ReportSourceResult,
  config: OperationalConfig
): ReportSourceResult {
  if (!binding || !data || !isCurrentLogisticsData(data))
    return fail("Operational source must be current logistics data");
  if (JSON.stringify(data.columns) !== JSON.stringify(base.columns))
    return fail("Incompatible logistics source contracts");
  if (config.mode === "duties" && (binding.recordIds || binding.companyRecords))
    return fail("Duty allocation requires full unfiltered source cohorts");
  return data;
}

function registerSourceCompanies(cohort: OperationalCohort, data: ReportSourceResult): void {
  for (const companyId of data.companyIds) {
    const sourceKey = data.source + ":" + companyId;
    if (cohort.sources.has(sourceKey)) fail("Duplicate operational source company");
    cohort.sources.add(sourceKey);
    cohort.companies.add(companyId);
  }
}

function containerIdentity(row: ReportSourceRow): string {
  return typeof row.containerNumber === "string" ? row.containerNumber.trim().toUpperCase().replace(/\s+/g, "") : "";
}

function appendLogisticsRows(
  cohort: OperationalCohort,
  data: ReportSourceResult,
  config: OperationalConfig,
  reportingDate: string
): void {
  const expectedKind = data.source === "erp-logistics" ? "erp" : "sp";
  for (const row of data.rows) {
    const number = containerIdentity(row);
    if (!number) fail("Container identity missing");
    // Owner-only rows: duplicate visible physical identifiers require a mapping
    // review, never automatic deduplication across source systems.
    if (cohort.physical.has(number)) fail("Duplicate physical container number; resolve source overlap");
    cohort.physical.add(number);
    if (row.sourceKind !== expectedKind) fail("Unexpected operational source identity");
    cohort.rows.push(deriveLogisticsRow(row, config, reportingDate));
  }
}

function allocateCohortDuties(
  cohort: OperationalCohort,
  datasets: ReadonlyMap<string, ReportSourceResult>,
  config: DutyConfig,
  reportingDate: string
): ReportSourceRow[] {
  const mapped = config.agents.map((a) => a.companyId);
  if (
    !sameSet([...cohort.companies], mapped) ||
    mapped.some((id) => !cohort.sources.has("erp-logistics:" + id) || !cohort.sources.has("sp-logistics:" + id))
  ) {
    return fail("Duty allocation requires ERP and SP owner cohorts for every mapped company");
  }
  const balance = datasets.get(config.balanceBindingKey);
  if (!balance || !sameSet(balance.companyIds, mapped))
    return fail("Duty ledger companies do not match operational scope");
  // Filtering before allocation would change the FIFO result. Table filters
  // and formatting are applied only after this whole-cohort calculation.
  return allocateDutyEstimate(cohort.rows, balance, config, reportingDate);
}

function compareOptionalValues(x: ReportCellValue | undefined, y: ReportCellValue | undefined): number {
  if (isBlank(x)) return isBlank(y) ? 0 : 1;
  if (isBlank(y)) return -1;
  return String(x).localeCompare(String(y));
}

function sortOperationalRows(rows: ReportSourceRow[], sortBy: OperationalConfig["sortBy"]): void {
  if (sortBy === "source-order") return;
  rows.sort((a, b) => compareOptionalValues(a[sortBy], b[sortBy]));
}

export function prepareOperationalDataset(
  section: TemplateTable,
  bindings: ReadonlyMap<string, TemplateBinding>,
  datasets: ReadonlyMap<string, ReportSourceResult>,
  reportingDate: string | undefined,
  consume: (rows: number) => void
): ReportSourceResult {
  const config = section.operational;
  const base = datasets.get(section.bindingKey);
  if (!base || !config || !reportingDate) return fail("Operational dataset or report date unavailable");
  const cohort: OperationalCohort = { sources: new Set(), physical: new Set(), rows: [], companies: new Set() };
  for (const key of [section.bindingKey, ...config.additionalBindingKeys]) {
    const data = requireLogisticsData(bindings.get(key), datasets.get(key), base, config);
    registerSourceCompanies(cohort, data);
    consume(data.rows.length);
    appendLogisticsRows(cohort, data, config, reportingDate);
  }
  const output =
    config.mode === "duties"
      ? allocateCohortDuties(cohort, datasets, config, reportingDate)
      : cohort.rows.filter((row) => config.scope === "all" || row.stage === config.scope);
  sortOperationalRows(output, config.sortBy);
  if (output.length > 5000) throw new WorksheetLayoutError("LAYOUT_LIMIT", "Operational section exceeds row budget");
  const companies = cohort.companies;
  // Mixed source identifiers are intentionally not converted into synthetic
  // database IDs. Ambiguous company/record references fail in formula engine.
  return {
    ...base,
    companyIds: [...companies].sort((a, b) => a - b),
    columns: [...base.columns, ...operationalColumns(config)],
    rows: output,
    emptyCompanyIds: [...companies].filter((id) => !output.some((r) => r.companyId === id)),
  };
}
