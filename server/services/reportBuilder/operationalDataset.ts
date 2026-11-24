import type { ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { isLogisticsSource, operationalColumns } from "@shared/reportBuilder/operationalConfig";
import type { TemplateBinding, TemplateTable } from "@shared/reportBuilder/templateDefinition";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
import { deriveLogisticsRow } from "./operationalDerivations";
import { allocateDutyEstimate } from "./dutyAllocation";

const fail = (message: string): never => {
  throw new WorksheetLayoutError("INVALID_FIELD", message);
};
const sameSet = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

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
  const sources = new Set<string>();
  const physical = new Set<string>();
  const rows: ReportSourceRow[] = [];
  const companies = new Set<number>();
  const keys = [section.bindingKey, ...config.additionalBindingKeys];
  for (const key of keys) {
    const binding = bindings.get(key);
    const data = datasets.get(key);
    if (
      !binding ||
      !data ||
      !isLogisticsSource(data.source) ||
      data.basis !== "current-state" ||
      data.from ||
      data.asOf
    )
      return fail("Operational source must be current logistics data");
    if (JSON.stringify(data.columns) !== JSON.stringify(base.columns))
      return fail("Incompatible logistics source contracts");
    if (config.mode === "duties" && (binding.recordIds || binding.companyRecords))
      return fail("Duty allocation requires full unfiltered source cohorts");
    for (const companyId of data.companyIds) {
      const sourceKey = data.source + ":" + companyId;
      if (sources.has(sourceKey)) return fail("Duplicate operational source company");
      sources.add(sourceKey);
      companies.add(companyId);
    }
    consume(data.rows.length);
    for (const row of data.rows) {
      const number =
        typeof row.containerNumber === "string" ? row.containerNumber.trim().toUpperCase().replace(/\s+/g, "") : "";
      if (!number) return fail("Container identity missing");
      // Owner-only rows: duplicate visible physical identifiers require a mapping
      // review, never automatic deduplication across source systems.
      if (physical.has(number)) return fail("Duplicate physical container number; resolve source overlap");
      physical.add(number);
      if (row.sourceKind !== (data.source === "erp-logistics" ? "erp" : "sp"))
        return fail("Unexpected operational source identity");
      rows.push(deriveLogisticsRow(row, config, reportingDate));
    }
  }
  let output: ReportSourceRow[];
  if (config.mode === "duties") {
    const mapped = config.agents.map((a) => a.companyId);
    if (
      !sameSet([...companies], mapped) ||
      mapped.some((id) => !sources.has("erp-logistics:" + id) || !sources.has("sp-logistics:" + id))
    ) {
      return fail("Duty allocation requires ERP and SP owner cohorts for every mapped company");
    }
    const balance = datasets.get(config.balanceBindingKey);
    if (!balance || !sameSet(balance.companyIds, mapped))
      return fail("Duty ledger companies do not match operational scope");
    // Filtering before allocation would change the FIFO result. Table filters
    // and formatting are applied only after this whole-cohort calculation.
    output = allocateDutyEstimate(rows, balance, config, reportingDate);
  } else output = rows.filter((row) => config.scope === "all" || row.stage === config.scope);
  if (config.sortBy !== "source-order") {
    const field = config.sortBy;
    output.sort((a, b) => {
      const x = a[field],
        y = b[field];
      if (x === null || x === undefined || x === "") return y === null || y === undefined || y === "" ? 0 : 1;
      if (y === null || y === undefined || y === "") return -1;
      return String(x).localeCompare(String(y));
    });
  }
  if (output.length > 5000) throw new WorksheetLayoutError("LAYOUT_LIMIT", "Operational section exceeds row budget");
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
