import { STATEMENT_DERIVED_COLUMNS, type StatementConfig } from "@shared/reportBuilder/statementConfig";
import type { ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";
const fail = (message: string): never => {
  throw new WorksheetLayoutError("INVALID_FIELD", message);
};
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
  const rows = base.rows.map((row) => {
    const mapping = typeof row.entryId === "number" ? mappings.get(row.entryId) : undefined;
    if (row.rowKind === "posted" && config.requireClassification && !mapping)
      return fail("Posted entry needs reviewed classification");
    const c = mapping?.containerId === undefined ? undefined : containerMap.get(mapping.containerId);
    if (mapping?.containerId !== undefined && !c) return fail("Mapped container unavailable");
    const offload = c?.offloadDate == null ? null : day(c.offloadDate);
    let due = typeof row.entryId === "number" ? (dueMap.get(row.entryId) ?? null) : null;
    let dueBasis = due ? "stored-override-at-capture" : null;
    if (!due && offload && config.paymentTermsDays !== undefined && mapping?.classification === "transport-charge") {
      const d = new Date(offload + "T00:00:00Z");
      d.setUTCDate(d.getUTCDate() + config.paymentTermsDays);
      due = day(d.toISOString().slice(0, 10));
      dueBasis = "reviewed-terms-from-offload";
    }
    return {
      ...row,
      containerId: c?.recordId ?? null,
      containerNumber: c?.containerNumber ?? null,
      numberPlate: c?.numberPlate ?? null,
      offloadDate: offload,
      dueDate: due,
      dueDateBasis: dueBasis,
      classification: row.rowKind === "posted" ? (mapping?.classification ?? "unclassified") : null,
      mappingBasis: row.rowKind === "posted" ? (mapping ? "reviewed-report-mapping" : "unclassified") : null,
    };
  });
  return { ...base, columns: [...base.columns, ...STATEMENT_DERIVED_COLUMNS], rows };
}
