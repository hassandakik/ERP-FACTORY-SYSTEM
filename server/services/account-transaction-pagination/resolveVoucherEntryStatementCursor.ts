// Extracted from ./voucherEntryStatement.ts
import { ContinuousCursorError, continuousCursorScope, decodeContinuousCursor } from "../../lib/continuousCursor";
import type { AccountKind, ContinuousWindow, DateContext, VoucherEntryCursor } from "./_helpersTypes";
import { isVoucherEntryCursor } from "./statementPages";

export function resolveVoucherEntryStatementCursor(
  kind: AccountKind,
  accountId: number,
  companyId: number | undefined,
  dates: DateContext,
  continuous: ContinuousWindow,
  values: unknown[]
) {
  const scope = continuousCursorScope("account-statement", {
    kind,
    accountId,
    companyId: companyId ?? null,
    startDate: dates.rawStart ?? null,
    endDate: dates.effectiveEndDate,
  });
  let cursor: VoucherEntryCursor | null = null;
  if (continuous.token) {
    const decoded = decodeContinuousCursor<unknown>(scope, continuous.token);
    if (!isVoucherEntryCursor(decoded, kind)) throw new ContinuousCursorError();
    cursor = decoded;
  }

  const chunkValues = [...values];
  const bind = (value: unknown): string => {
    chunkValues.push(value);
    return `$${chunkValues.length}`;
  };
  const cursorCondition = nextVoucherCondition(kind, cursor, bind);
  const limitParam = bind(continuous.limit + 1);
  return { scope, cursor, chunkValues, cursorCondition, limitParam };
}

function nextVoucherCondition(kind: AccountKind, cursor: VoucherEntryCursor | null, bind: (value: unknown) => string) {
  if (!cursor) return "TRUE";
  const dateParam = bind(cursor.sortDate);
  const idParam = bind(cursor.sortId);
  if (kind === "ledger") {
    return `(sort_date, sort_id) > (${dateParam}::date, ${idParam})`;
  }
  const entryParam = bind(cursor.sortEntryId);
  return `(sort_date > ${dateParam}::date OR (sort_date = ${dateParam}::date AND (sort_id > ${idParam} OR (sort_id = ${idParam} AND sort_entry_id > ${entryParam}))))`;
}
