import type { TemplateDefinition, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import type { ReportSnapshot } from "@shared/reportBuilder/snapshot";
import type { PlannedWorksheet, WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";
import type { ReportGenerationIssue } from "@shared/reportBuilder/generationCommands";
import type { ReportSourceResult } from "@shared/reportBuilder/dataSources";
import { resolveLayoutDatasets } from "./layoutSnapshot";
import { failReconciliation as fail, type AddQualityIssue } from "./reconciliationEvidence";
import { reconcileDataset } from "./datasetReconciliation";
import { checkSelection } from "./selectionReconciliation";
import { verifySection } from "./sectionReconciliation";

export { reconcileDataset } from "./datasetReconciliation";

interface WorksheetReconciliation {
  readonly plan: WorksheetPlan;
  readonly datasets: ReadonlyMap<string, ReportSourceResult>;
  readonly add: AddQualityIssue;
}

/** At most 127 issues are kept; the 128th slot records that the limit was reached. */
function createIssueCollector() {
  const issues: ReportGenerationIssue[] = [];
  const add: AddQualityIssue = (code, severity, location = {}) => {
    if (issues.length < 127) issues.push({ code, severity, ...location });
    else if (issues.length === 127) issues.push({ code: "QUALITY_ISSUE_LIMIT", severity: "error" });
  };
  return { issues, add };
}

function verifyPlanEnvelope(definition: TemplateDefinition, snapshot: ReportSnapshot | null, plan: WorksheetPlan) {
  if (
    plan.snapshotSha256 !== (snapshot?.metadata.sha256 ?? null) ||
    plan.sheets.length !== definition.worksheets.length
  )
    fail();
  if (snapshot) {
    const rowCount = snapshot.datasets.reduce((n, d) => n + d.data.rows.length, 0);
    const bytes = snapshot.metadata.datasets.reduce((n, d) => n + d.bytes, 0);
    if (rowCount !== snapshot.metadata.rowCount || bytes !== snapshot.metadata.bytes) fail();
  }
}

function reconcileBoundDataset(
  definition: TemplateDefinition,
  bindingKey: string,
  data: ReportSourceResult,
  add: AddQualityIssue
) {
  try {
    const binding = definition.bindings.find((b) => b.key === bindingKey);
    if (!binding) fail();
    checkSelection(binding, data);
    reconcileDataset(data);
  } catch {
    add("SOURCE_RECONCILIATION_FAILED", "error", { bindingKey });
  }
  if (data.emptyCompanyIds.length && data.source !== "intercompany-links")
    add("EMPTY_SOURCE_COMPANY", "warning", { bindingKey });
  if (data.rows.some((r) => r.openingSideAssumed === true)) add("ASSUMED_OPENING_SIDE", "warning", { bindingKey });
}

function reconcileWorksheet(sheet: TemplateWorksheet, planned: PlannedWorksheet, base: WorksheetReconciliation) {
  if (planned.key !== sheet.key || planned.name !== sheet.name || planned.sections.length !== sheet.sections.length)
    fail();
  const cells = new Map(planned.cells.map((c) => [c.row + ":" + c.column, c.value]));
  const get = (r: number, c: number) => cells.get(r + ":" + c);
  for (const section of sheet.sections) {
    const loc = { sheetKey: sheet.key, sectionKey: section.key };
    const range = planned.sections.find((s) => s.key === section.key);
    if (!range) {
      base.add("SECTION_MISSING", "error", loc);
      continue;
    }
    try {
      verifySection(section, range, { ...base, get, sheetKey: sheet.key, loc });
    } catch {
      base.add("SECTION_RECONCILIATION_FAILED", "error", loc);
    }
  }
}

/** Independent re-check of a worksheet plan against the definition and captured snapshot evidence. */
export function reconcilePlan(
  definition: TemplateDefinition,
  snapshot: ReportSnapshot | null,
  plan: WorksheetPlan
): ReportGenerationIssue[] {
  const { issues, add } = createIssueCollector();
  const datasets = resolveLayoutDatasets(definition, snapshot);
  verifyPlanEnvelope(definition, snapshot, plan);
  for (const [bindingKey, data] of datasets) reconcileBoundDataset(definition, bindingKey, data, add);
  for (const [index, sheet] of definition.worksheets.entries())
    reconcileWorksheet(sheet, plan.sheets[index], { plan, datasets, add });
  return issues;
}
