import { flagFutureDated } from "../helpers/statementWindow";
import { presentAccountMigrationStatementRow } from "../../lib/accountMigrationStatementNarration";
import { summarizeAccountStatementCurrency } from "../accounting/account/accountStatementCurrency";
import { toMoney } from "../../lib/money";
import type {
  AccountKind,
  DateContext,
  Pagination,
  ContinuousStatementMeta,
  VoucherEntryCursor,
  CustomerCursor,
  StatementSummary,
  StatementPage,
} from "./_helpersTypes";

export const PAGE_SIZES = { defaultPageSize: 100, maxPageSize: 250 };
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function statementSummaryNumbers(summary: StatementSummary | null | undefined): {
  total: number;
  periodDebitTotal: number;
  periodCreditTotal: number;
} {
  return {
    total: Number(summary?.total ?? 0) || 0,
    periodDebitTotal: toMoney(String(summary?.debitTotal ?? "")).toNumber(),
    periodCreditTotal: toMoney(String(summary?.creditTotal ?? "")).toNumber(),
  };
}

export function continuousMeta(
  summary: StatementSummary | null | undefined,
  prePeriodNet: number
): ContinuousStatementMeta {
  const { total, periodDebitTotal, periodCreditTotal } = statementSummaryNumbers(summary);
  return { total, periodDebitTotal, periodCreditTotal, prePeriodNet };
}

export function summaryFromContinuousMeta(meta: ContinuousStatementMeta): StatementSummary {
  return {
    total: meta.total,
    debitTotal: meta.periodDebitTotal,
    creditTotal: meta.periodCreditTotal,
  };
}

export function isContinuousStatementMeta(value: unknown): value is ContinuousStatementMeta {
  if (!value || typeof value !== "object") return false;
  const meta = value as Partial<ContinuousStatementMeta>;
  return (
    Number.isInteger(meta.total) &&
    Number(meta.total) >= 0 &&
    Number.isFinite(meta.periodDebitTotal) &&
    Number.isFinite(meta.periodCreditTotal) &&
    Number.isFinite(meta.prePeriodNet)
  );
}

export function statementRowNet(row: unknown): number {
  if (!row || typeof row !== "object") return 0;
  const record = row as Record<string, unknown>;
  const debit = toMoney(String(record.debitAmount ?? "")).toNumber();
  const credit = toMoney(String(record.creditAmount ?? "")).toNumber();
  return debit - credit;
}

export function buildPageResponse(
  rows: unknown[],
  summary: StatementSummary | null | undefined,
  precedingPageNet: number,
  prePeriodNet: number,
  pagination: Pagination,
  dates: DateContext
): StatementPage {
  const { total, periodDebitTotal, periodCreditTotal } = statementSummaryNumbers(summary);
  const totalPages = total === 0 ? 0 : Math.ceil(total / pagination.limit);
  return {
    transactions: flagFutureDated(rows, dates.businessDate).rows.map(presentAccountMigrationStatementRow),
    currencySummary: summarizeAccountStatementCurrency(rows),
    // This is the opening balance for the selected page. The frontend adds the
    // account master opening balance separately, exactly as it did before paging.
    preNetBalance: prePeriodNet + precedingPageNet,
    periodPreNetBalance: prePeriodNet,
    periodDebitTotal,
    periodCreditTotal,
    closingNetBalance: prePeriodNet + periodDebitTotal - periodCreditTotal,
    total,
    page: pagination.page,
    limit: pagination.limit,
    totalPages,
    hasNextPage: pagination.page < totalPages,
    hasPreviousPage: pagination.page > 1 && totalPages > 0,
    asOfDate: dates.asOfDate,
    startDate: dates.rawStart ?? null,
    endDate: dates.effectiveEndDate ?? null,
    businessDate: dates.businessDate,
  };
}

export function buildContinuousResponse(options: {
  rows: unknown[];
  summary: StatementSummary | null | undefined;
  prePeriodNet: number;
  previousChunkNet: number;
  limit: number;
  dates: DateContext;
  hadCursor: boolean;
  hasMore: boolean;
  nextCursor: string | null;
}): StatementPage {
  const { rows, summary, prePeriodNet, previousChunkNet, limit, dates, hadCursor, hasMore, nextCursor } = options;
  const { total, periodDebitTotal, periodCreditTotal } = statementSummaryNumbers(summary);
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const chunkOpeningNet = prePeriodNet + previousChunkNet;
  return {
    transactions: flagFutureDated(rows, dates.businessDate).rows.map(presentAccountMigrationStatementRow),
    currencySummary: summarizeAccountStatementCurrency(rows),
    preNetBalance: chunkOpeningNet,
    periodPreNetBalance: prePeriodNet,
    periodDebitTotal,
    periodCreditTotal,
    closingNetBalance: prePeriodNet + periodDebitTotal - periodCreditTotal,
    total,
    page: 1,
    limit,
    totalPages,
    hasNextPage: hasMore,
    hasPreviousPage: hadCursor,
    asOfDate: dates.asOfDate,
    startDate: dates.rawStart ?? null,
    endDate: dates.effectiveEndDate ?? null,
    businessDate: dates.businessDate,
    continuous: true,
    chunkOpeningNet,
    hasMore,
    nextCursor,
  };
}

export function finiteNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function cursorDate(value: unknown): string | null {
  // pg parses a DATE at local midnight. A UTC conversion can move the cursor to yesterday.
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return [value.getFullYear(), value.getMonth() + 1, value.getDate()]
      .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0"))
      .join("-");
  }
  const text = String(value ?? "").slice(0, 10);
  return ISO_DATE.test(text) ? text : null;
}

export function isVoucherEntryCursor(value: unknown, kind: AccountKind): value is VoucherEntryCursor {
  if (!value || typeof value !== "object") return false;
  const cursor = value as Partial<VoucherEntryCursor>;
  return (
    typeof cursor.sortDate === "string" &&
    ISO_DATE.test(cursor.sortDate) &&
    Number.isInteger(cursor.sortId) &&
    Number.isFinite(cursor.net) &&
    isContinuousStatementMeta(cursor.meta) &&
    (kind === "ledger" || Number.isInteger(cursor.sortEntryId))
  );
}

export function isCustomerCursor(value: unknown): value is CustomerCursor {
  if (!value || typeof value !== "object") return false;
  const cursor = value as Partial<CustomerCursor>;
  return (
    typeof cursor.sortDate === "string" &&
    ISO_DATE.test(cursor.sortDate) &&
    Number.isInteger(cursor.sortId) &&
    Number.isFinite(cursor.net) &&
    isContinuousStatementMeta(cursor.meta)
  );
}
