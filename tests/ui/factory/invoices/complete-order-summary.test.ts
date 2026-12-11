import { describe, expect, it } from "vitest";
import { readCompleteOrderSummary } from "@/lib/readCompleteOrderSummary";

const response = (ids: number[], total?: number, page = 1, size = 2) =>
  new Response(JSON.stringify(ids.map((id) => ({ id }))), {
    headers:
      total === undefined
        ? {}
        : { "X-Total-Count": String(total), "X-Page": String(page), "X-Page-Size": String(size) },
  });
describe("complete factory order summaries", () => {
  it("reads beyond the first page before exposing a complete list", async () => {
    const calls: string[] = [];
    const result = await readCompleteOrderSummary<{ id: number }>("/orders?profile=summary", undefined, async (url) => {
      calls.push(url);
      return calls.length === 1 ? response([1, 2], 3) : response([3], 3, 2);
    });
    expect(calls).toEqual(["/orders?profile=summary", "/orders?profile=summary&page=2"]);
    expect(result).toEqual({ rows: [{ id: 1 }, { id: 2 }, { id: 3 }], complete: true });
  });
  it("withholds column facets when count headers are missing", async () => {
    const result = await readCompleteOrderSummary("/orders", undefined, async () => response([1, 2]));
    expect(result.complete).toBe(false);
    expect(result.rows).toHaveLength(2);
  });
  it("detects a duplicate page caused by changed data", async () => {
    let call = 0;
    const result = await readCompleteOrderSummary("/orders", undefined, async () =>
      ++call === 1 ? response([1, 2], 3) : response([2], 3, 2)
    );
    expect(result.complete).toBe(false);
    expect(result.rows).toHaveLength(2);
  });
});
