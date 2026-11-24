import { isFxAccountKind } from "./fxConfig";
import type { ReportSourceRequest } from "./dataSources";

/**
 * Cross-field checks behind reportSourceRequestSchema's superRefine. The
 * validators run in the schema's historical order and report the same
 * messages, so callers that match on them keep working.
 */
export type SourceRequestIssue = (message: string) => void;
type AccountSelections = NonNullable<ReportSourceRequest["accountSelections"]>;

const AS_OF_REQUIRED_SOURCES: readonly string[] = [
  "posted-voucher-lines",
  "property-posted-payments",
  "supplier-partner-offloads",
  "account-statement",
  "manual-inputs",
];

export function validateRecordSelection(request: ReportSourceRequest, issue: SourceRequestIssue): void {
  if (request.recordIds && request.companyRecords) issue("Select either common IDs or company-qualified IDs");
  if (!request.companyRecords) return;
  const companyIds = request.companyRecords.map((selection) => selection.companyId);
  if (
    new Set(companyIds).size !== companyIds.length ||
    companyIds.length !== request.companyIds.length ||
    companyIds.some((id) => !request.companyIds.includes(id))
  )
    issue("Company-qualified selections must match the requested scope");
}

export function validateAccountScope(request: ReportSourceRequest, issue: SourceRequestIssue): void {
  if (request.source === "account-balances" || request.source === "account-fx-closing")
    validateBalanceAccounts(request, issue);
  else if (request.source === "account-statement") validateStatementAccount(request, issue);
  else if (request.accountKind || request.accountSelections) issue("Account kind is only supported for balances");
}

function invalidMixedAccountSelection(request: ReportSourceRequest, selections: AccountSelections): boolean {
  const selectedCompanies = new Set(selections.map((a) => a.companyId));
  return !!(
    request.accountKind ||
    request.recordIds ||
    request.companyRecords ||
    selectedCompanies.size !== request.companyIds.length ||
    request.companyIds.some((companyId) => !selectedCompanies.has(companyId)) ||
    selections.length > request.maxRows
  );
}

function validateBalanceAccounts(request: ReportSourceRequest, issue: SourceRequestIssue): void {
  if (request.accountSelections && invalidMixedAccountSelection(request, request.accountSelections))
    issue("Invalid mixed account selection or scope");
  if (
    (!request.accountSelections && (!request.accountKind || (!request.recordIds && !request.companyRecords))) ||
    !request.asOf
  )
    issue("Balances require account kind, explicit IDs and as-of date");
}

function validateStatementAccount(request: ReportSourceRequest, issue: SourceRequestIssue): void {
  if (
    request.companyIds.length !== 1 ||
    !request.accountKind ||
    request.recordIds?.length !== 1 ||
    request.companyRecords ||
    request.accountSelections ||
    !request.asOf ||
    request.maxRows < 2
  )
    issue("Statement requires one explicit canonical account, as-of date and at least two rows");
}

export function validateManualInputScope(request: ReportSourceRequest, issue: SourceRequestIssue): void {
  if (request.source !== "manual-inputs") {
    if (request.manualInputs) issue("Manual selection requires manual-inputs source");
    return;
  }
  if (
    !request.manualInputs ||
    request.companyIds.length !== 1 ||
    !request.asOf ||
    request.from ||
    request.recordIds ||
    request.companyRecords ||
    request.manualInputs.entries.length > request.maxRows
  )
    issue("Manual inputs require one owning company, explicit typed keys and date");
}

export function validateFxClosingScope(request: ReportSourceRequest, issue: SourceRequestIssue): void {
  if (request.source !== "account-fx-closing") {
    if (request.fxClosing) issue("FX closing configuration requires FX source");
    return;
  }
  if (
    !request.fxClosing ||
    !request.accountSelections ||
    request.from ||
    request.accountSelections.some((a) => !isFxAccountKind(a.accountKind))
  )
    issue("FX closing requires explicit eligible monetary accounts and an as-of date, without a movement period");
}

export function validateIntercompanyScope(request: ReportSourceRequest, issue: SourceRequestIssue): void {
  if (
    request.source === "intercompany-links" &&
    (!request.recordIds ||
      request.companyRecords ||
      request.companyIds.length < 2 ||
      request.recordIds.length > request.maxRows)
  )
    issue("Intercompany links require explicit link IDs and both company scopes");
}

export function validateSourcePeriod(request: ReportSourceRequest, issue: SourceRequestIssue): void {
  if (AS_OF_REQUIRED_SOURCES.includes(request.source)) {
    if (!request.asOf) issue("As-of date required");
  } else if (
    request.source !== "account-balances" &&
    request.source !== "account-fx-closing" &&
    (request.from || request.asOf)
  )
    issue("Current-state source does not support historical periods");
}
