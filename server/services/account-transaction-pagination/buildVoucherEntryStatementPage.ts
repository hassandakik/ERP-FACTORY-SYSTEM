// Extracted from ./voucherEntryStatement.ts
import { encodeContinuousCursor } from "../../lib/continuousCursor";
import type {
  AccountKind,
  ContinuousStatementMeta,
  ContinuousWindow,
  DateContext,
  StatementPage,
  StatementQueryResult,
  VoucherEntryCursor,
} from "./_helpersTypes";
import {
  buildContinuousResponse,
  cursorDate,
  finiteNumber,
  statementRowNet,
  summaryFromContinuousMeta,
} from "./statementPages";
import type { resolveVoucherEntryStatementCursor } from "./resolveVoucherEntryStatementCursor";

export function buildVoucherEntryStatementPage(
  { cursor, scope }: Pick<ReturnType<typeof resolveVoucherEntryStatementCursor>, "cursor" | "scope">,
  chunkResult: StatementQueryResult,
  continuous: ContinuousWindow,
  kind: AccountKind,
  meta: ContinuousStatementMeta,
  dates: DateContext
) {
  const hasMore = chunkResult.rows.length > continuous.limit;
  const visibleRaw = chunkResult.rows.slice(0, continuous.limit);
  const rows = visibleRaw.map(({ sort_date: _date, sort_id: _id, sort_entry_id: _entry, ...row }) => row);
  const previousChunkNet = cursor?.net ?? 0;
  const chunkNet = rows.reduce((sum, row) => sum + statementRowNet(row), 0);
  const last = visibleRaw.at(-1);
  let nextCursor: string | null = null;
  if (hasMore && last) {
    const sortDate = cursorDate(last.sort_date);
    const sortId = finiteNumber(last.sort_id);
    const sortEntryId = finiteNumber(last.sort_entry_id);
    if (!sortDate || sortId === null) {
      throw new Error("account-statement-cursor-row-invalid");
    }
    const net = previousChunkNet + chunkNet;
    let payload: VoucherEntryCursor;
    if (kind === "ledger") {
      payload = { sortDate, sortId, net, meta };
    } else {
      if (sortEntryId === null) {
        throw new Error("account-statement-cursor-row-invalid");
      }
      payload = { sortDate, sortId, sortEntryId, net, meta };
    }
    nextCursor = encodeContinuousCursor(scope, payload);
  }
  return {
    done: true as const,
    value: buildContinuousResponse({
      rows,
      summary: summaryFromContinuousMeta(meta),
      prePeriodNet: meta.prePeriodNet,
      previousChunkNet,
      limit: continuous.limit,
      dates,
      hadCursor: !!cursor,
      hasMore,
      nextCursor,
    }) satisfies Awaited<Promise<StatementPage>>,
  };
}
