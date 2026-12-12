import type { TemplateBinding } from "@shared/reportBuilder/templateDefinition";
import type { ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { accountIdentityKey } from "@shared/reportBuilder/dataSources";
import { failReconciliation as fail, rowAccountKey } from "./reconciliationEvidence";

const sortedIds = (ids: readonly number[]) => JSON.stringify([...ids].sort((a, b) => a - b));

function verifySelectionScope(binding: TemplateBinding, data: ReportSourceResult) {
  if (data.source !== binding.source || sortedIds(data.companyIds) !== sortedIds(binding.companyIds)) fail();
  if (data.rows.some((r) => !data.companyIds.includes(r.companyId))) fail();
}

type ManualInputEntry = NonNullable<TemplateBinding["manualInputs"]>["entries"][number];

function verifyManualInputRow(binding: TemplateBinding, row: ReportSourceRow | undefined, entry: ManualInputEntry) {
  if (
    !row ||
    row.templateId !== binding.manualInputs?.templateId ||
    row.kind !== entry.kind ||
    !Number.isSafeInteger(row.revision) ||
    Number(row.revision) < 1 ||
    (entry.kind === "money" && row.currency !== entry.currency) ||
    (entry.kind === "quantity" && row.unit !== entry.unit)
  )
    fail();
}

function verifyManualInputSelection(binding: TemplateBinding, data: ReportSourceResult) {
  const entries = binding.manualInputs?.entries;
  if (
    !entries ||
    entries.length !== data.rows.length ||
    new Set(data.rows.map((r) => r.inputKey)).size !== entries.length
  )
    fail();
  for (const entry of entries)
    verifyManualInputRow(
      binding,
      data.rows.find((r) => r.inputKey === entry.key),
      entry
    );
}

function verifyStatementSelection(binding: TemplateBinding, data: ReportSourceResult) {
  if (data.rows.some((r) => r.accountId !== binding.recordIds?.[0] || r.accountKind !== binding.accountKind)) fail();
}

function verifyAccountSelection(
  data: ReportSourceResult,
  accountSelections: NonNullable<TemplateBinding["accountSelections"]>
) {
  const selected = new Set(accountSelections.map(accountIdentityKey));
  for (const r of data.rows) {
    const key = rowAccountKey(r);
    if (key === null || !selected.delete(key)) fail();
  }
  if (selected.size) fail();
}

function verifyIntercompanySelection(binding: TemplateBinding, data: ReportSourceResult) {
  const selected = new Set(binding.recordIds);
  for (const r of data.rows)
    if (!selected.delete(r.recordId) || !data.companyIds.includes(Number(r.destinationCompanyId))) fail();
  if (selected.size) fail();
}

function selectedCompanyRecords(binding: TemplateBinding) {
  return new Set(
    binding.companyIds.flatMap((id) =>
      (binding.companyRecords?.find((r) => r.companyId === id)?.recordIds ?? binding.recordIds ?? []).map(
        (record) => id + ":" + record
      )
    )
  );
}

function verifyRecordSelection(binding: TemplateBinding, data: ReportSourceResult) {
  const selected = selectedCompanyRecords(binding);
  for (const r of data.rows)
    if (!selected.delete(r.companyId + ":" + r.recordId) || (binding.accountKind && r.kind !== binding.accountKind))
      fail();
  if (selected.size) fail();
}

/** Captured rows must be exactly the records the binding selected, for the selected companies. */
export function checkSelection(binding: TemplateBinding, data: ReportSourceResult) {
  verifySelectionScope(binding, data);
  if (data.source === "manual-inputs") return verifyManualInputSelection(binding, data);
  if (data.source === "account-statement") return verifyStatementSelection(binding, data);
  if (binding.accountSelections) return verifyAccountSelection(data, binding.accountSelections);
  if (data.source === "intercompany-links") return verifyIntercompanySelection(binding, data);
  if (binding.recordIds || binding.companyRecords) verifyRecordSelection(binding, data);
}
