/**
 * The continuous account statement builds its next cursor from the last row
 * of a chunk: a row without its sort keys fails with an internal technical
 * identifier (never a user-facing sentence), and a valid chunk signs a cursor
 * that carries the running net forward.
 */
import { describe, expect, it } from "vitest";
import { buildVoucherEntryStatementPage } from "../server/services/account-transaction-pagination/buildVoucherEntryStatementPage";
import { decodeContinuousCursor } from "../server/lib/continuousCursor";
import { defined } from "@shared/defined";

const meta = { total: 3, periodDebitTotal: 30, periodCreditTotal: 0, prePeriodNet: 0 };
const dates = { effectiveEndDate: undefined, asOfDate: "2026-12-01", businessDate: "2026-12-01" };
const row = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  debitAmount: "10",
  creditAmount: "0",
  sort_date: "2026-11-0" + id,
  sort_id: id,
  sort_entry_id: id * 10,
  ...extra,
});

const cursorScope: Parameters<typeof buildVoucherEntryStatementPage>[0] = { cursor: null, scope: "statement:test" };

function page(kind: "ledger" | "bank", rows: Record<string, unknown>[]) {
  return buildVoucherEntryStatementPage(cursorScope, { rows }, { limit: 2 }, kind, meta, dates);
}

describe("continuous account statement cursor", () => {
  it("signs the next cursor from the last visible row and carries the running net", () => {
    const result = page("bank", [row(1), row(2), row(3)]);
    const body = result.value as { nextCursor: string | null; hasMore: boolean };
    expect(body.hasMore).toBe(true);
    const cursor = decodeContinuousCursor<Record<string, unknown>>(
      "statement:test",
      defined(body.nextCursor, "body.nextCursor")
    );
    expect(cursor).toMatchObject({ sortDate: "2026-11-02", sortId: 2, sortEntryId: 20, meta });
    expect(typeof cursor.net).toBe("number");
  });

  it("fails with an internal identifier when the last row has no sort keys", () => {
    expect(() => page("ledger", [row(1), row(2, { sort_date: null }), row(3)])).toThrow(
      /^account-statement-cursor-row-invalid$/
    );
    expect(() => page("bank", [row(1), row(2, { sort_entry_id: undefined }), row(3)])).toThrow(
      /^account-statement-cursor-row-invalid$/
    );
  });

  it("issues no cursor for the final chunk", () => {
    const body = page("ledger", [row(1), row(2)]).value as { nextCursor: string | null; hasMore: boolean };
    expect(body).toMatchObject({ hasMore: false, nextCursor: null });
  });
});
