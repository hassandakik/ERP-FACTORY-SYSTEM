import { describe, it, expect } from "vitest";
import { readPressingColumnHistory, pressingHistoryRowKey } from "./readPressingColumnHistory";
import type { PressingDetailRow, PressingReportResponse } from "./pressingReportClient";

const asOf = "2026-12-11T07:00:00.000Z";
const row = (id: number) => ({ id, referenceNumber: "REF-" + id } as PressingDetailRow);
const summary = { totalBales: 251, totalKg: "0", voidedBales: 0, byOperator: [] };
const page = (page: number, rows: PressingDetailRow[], total = 251): PressingReportResponse => ({ rows, total, page, limit: 250, mode: "detailed", asOf, summary, overview: summary });
const filters = { status: "active", mode: "detailed", page: 1, limit: 50 } as const;

describe("pressing column history", () => {
  it("uses the same server cutoff on every page", async () => {
    const requested: Array<string | undefined> = [];
    const result = await readPressingColumnHistory(filters, undefined, async (query) => {
      requested.push(query.asOf);
      return query.page === 1 ? page(1, Array.from({ length: 250 }, (_, i) => row(i + 1))) : page(2, [row(251)]);
    });
    expect(requested).toEqual([undefined, asOf]);
    expect(result.rows).toHaveLength(251);
    expect(new Set(result.rows.map(pressingHistoryRowKey)).size).toBe(251);
  });
  it("rejects duplicate rows across pages", async () => {
    await expect(readPressingColumnHistory(filters, undefined, async (query) =>
      query.page === 1 ? page(1, Array.from({ length: 250 }, (_, i) => row(i + 1))) : page(2, [row(250)]),
    )).rejects.toThrow("duplicate");
  });
  it("withholds filters on an oversized report", async () => {
    await expect(readPressingColumnHistory(filters, undefined, async () => page(1, [], 5001))).rejects.toThrow("Narrow");
  });
});
