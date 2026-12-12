import Decimal from "decimal.js";
import type { ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { accountIdentityKey, REPORT_ACCOUNT_KINDS, type ReportAccountKind } from "@shared/reportBuilder/dataSources";
import type { ReportGenerationIssue } from "@shared/reportBuilder/generationCommands";
import type { SectionRange, WorksheetPlan } from "@shared/reportBuilder/worksheetLayout";

/** Exact arithmetic shared by every independent reconciliation check. */
export const ReconciliationDecimal = Decimal.clone({ precision: 100 });

/** Parse a captured plain decimal string/number; anything else is refused. */
export function numericEvidence(value: unknown): Decimal {
  if (
    (typeof value !== "string" && typeof value !== "number") ||
    !/^-?\d+(?:\.\d+)?$/.test(String(value)) ||
    String(value).length > 60
  )
    throw Error("Invalid numeric evidence");
  return new ReconciliationDecimal(value);
}

export function failReconciliation(): never {
  throw Error("Reconciliation failed");
}

/** USD posted balance identity: opening + debit - credit = closing, with non-negative movement buckets. */
export function postedBalance(row: ReportSourceRow) {
  const opening = numericEvidence(row.opening),
    debit = numericEvidence(row.periodDebit),
    credit = numericEvidence(row.periodCredit),
    closing = numericEvidence(row.closing);
  if (row.currency !== "USD" || debit.lt(0) || credit.lt(0) || !opening.plus(debit).minus(credit).eq(closing))
    failReconciliation();
  return { opening, debit, credit, closing };
}

/** Account identity of a captured balance row, or null when its kind is not a report account kind. */
export function rowAccountKey(row: ReportSourceRow) {
  if (!REPORT_ACCOUNT_KINDS.includes(row.kind as ReportAccountKind)) return null;
  return accountIdentityKey({
    companyId: row.companyId,
    accountId: row.recordId,
    accountKind: row.kind as ReportAccountKind,
  });
}

export type PlannedCellReader = (row: number, column: number) => unknown;
export type AddQualityIssue = (
  code: string,
  severity: "error" | "warning",
  location?: Partial<ReportGenerationIssue>
) => void;
export interface SectionReconciliationContext {
  readonly plan: WorksheetPlan;
  readonly datasets: ReadonlyMap<string, ReportSourceResult>;
  readonly get: PlannedCellReader;
  readonly sheetKey: string;
  readonly loc: { sheetKey: string; sectionKey: string };
  readonly add: AddQualityIssue;
}

/** Planned columns must be the configured fields, in order, under the configured header text. */
export function headersMatch(
  range: SectionRange,
  columns: readonly { field: string; header: string }[],
  get: PlannedCellReader
) {
  const header = range.header;
  if (!header || range.columns.length !== columns.length) return false;
  return columns.every(
    (c, i) => range.columns[i]?.field === c.field && get(header.top, range.columns[i].column) === c.header
  );
}
