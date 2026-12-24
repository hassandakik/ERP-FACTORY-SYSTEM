/** Small captured datasets and template sections for report builder tests. */
import type { ReportSourceResult, ReportSourceRow } from "../../shared/reportBuilder/dataSources";
import type { TemplateTable } from "../../shared/reportBuilder/templateDefinition";
import { listReportSourceDescriptors } from "../../server/services/reportBuilder/source-engine/sourceEngine";

export type Cell = string | number | boolean | null;
export const sourceData = (
  source: ReportSourceResult["source"],
  rows: ReportSourceRow[],
  change: Partial<ReportSourceResult> = {}
): ReportSourceResult => ({
  source,
  companyIds: [1],
  columns: listReportSourceDescriptors().find((d) => d.id === source)?.columns ?? [],
  rows,
  emptyCompanyIds: [],
  basis: "current-state",
  from: null,
  asOf: null,
  consistency: "single-read-transaction",
  ...change,
});
export const tableSection = (change: Partial<TemplateTable> = {}): TemplateTable => ({
  key: "t",
  kind: "table",
  anchor: { row: 1, column: 1 },
  bindingKey: "erp",
  columns: [{ field: "containerNumber", header: "Container" }],
  allowEmpty: true,
  filters: [],
  totals: [],
  footerLabel: "Total",
  emptyLabel: "No records",
  ...change,
});
export const logisticsRow = (recordId: number, change: Record<string, Cell> = {}): ReportSourceRow => ({
  companyId: 1,
  recordId,
  sourceKind: "erp",
  containerNumber: `C${recordId}`,
  status: "Offloaded",
  stage: "completed",
  agent: " Agent A ",
  dutyFee: "100.00",
  feeCurrency: "USD",
  offloadDate: "2026-02-01",
  borderDate: "2026-01-20",
  createdAt: "2026-01-01",
  eta: null,
  ...change,
});
