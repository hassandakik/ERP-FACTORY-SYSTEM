import { describe, expect, it } from "vitest";
import { completeAccountStatement } from "@/lib/completeAccountStatement";
import type { AccountStatementChunk } from "@/lib/accountStatementContinuousClient";

function page(ids: number[], total: number, hasMore: boolean): AccountStatementChunk<{ entryId: number }> {
  return {
    transactions: ids.map((entryId) => ({ entryId })),
    preNetBalance: 0,
    periodPreNetBalance: 0,
    periodDebitTotal: 0,
    periodCreditTotal: 0,
    closingNetBalance: 0,
    total,
    limit: 250,
    asOfDate: "2026-12-06",
    startDate: null,
    endDate: "2026-12-06",
    continuous: true,
    chunkOpeningNet: 0,
    hasMore,
    nextCursor: hasMore ? "cursor" : null,
  };
}

describe("complete account statement", () => {
  it("waits for every authorized cursor chunk", () => {
    expect(completeAccountStatement([page([1, 2], 3, true)]).complete).toBe(false);
    expect(completeAccountStatement([page([1, 2], 3, true), page([3], 3, false)])).toMatchObject({
      complete: true,
      transactions: [{ entryId: 1 }, { entryId: 2 }, { entryId: 3 }],
    });
  });

  it("refuses missing, duplicate and changing totals", () => {
    expect(() => completeAccountStatement([page([1, 1], 2, false)])).toThrow(/incomplete/);
    expect(() => completeAccountStatement([page([1], 2, false)])).toThrow(/incomplete/);
    expect(() => completeAccountStatement([page([1], 2, true), page([2], 3, false)])).toThrow(/changed/);
  });
});
