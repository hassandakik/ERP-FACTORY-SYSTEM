// Extracted from ./financialAnalysisEngine.ts
import {
  REPORT_ACCOUNT_KINDS,
  type ReportAccountIdentity,
  type ReportAccountKind,
  type ReportSourceRow,
} from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

export function fail(message: string): never {
  throw new WorksheetLayoutError("FINANCIAL_DATA", message);
}

export function accountMember(row: ReportSourceRow): ReportAccountIdentity {
  if (
    !REPORT_ACCOUNT_KINDS.includes(row.kind as ReportAccountKind) ||
    !Number.isSafeInteger(row.companyId) ||
    !Number.isSafeInteger(row.recordId) ||
    row.companyId <= 0 ||
    row.recordId <= 0 ||
    row.currency !== "USD" ||
    typeof row.name !== "string" ||
    typeof row.openingSideAssumed !== "boolean"
  ) {
    return fail("Invalid financial account identity, currency or metadata");
  }
  return { companyId: row.companyId, accountKind: row.kind as ReportAccountKind, accountId: row.recordId };
}
