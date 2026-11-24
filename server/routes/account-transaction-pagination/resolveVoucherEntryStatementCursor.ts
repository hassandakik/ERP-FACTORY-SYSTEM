// Extracted from ./voucherEntryStatement.ts
import { ContinuousCursorError, continuousCursorScope, decodeContinuousCursor } from "../../lib/continuousCursor";
import type { AccountKind, ContinuousWindow, DateContext, VoucherEntryCursor } from "./_helpers";
import { isVoucherEntryCursor } from "./_helpers";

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
  return { scope, cursor, chunkValues, bind };
}
