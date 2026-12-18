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
  it("re-reads once when the list changed between pages, and exposes the stable second read", async () => {
    const calls: string[] = [];
    const result = await readCompleteOrderSummary("/orders", undefined, async (url) => {
      calls.push(url);
      const page = url.includes("page=2") ? 2 : 1;
      // The first chain sees row 2 again on page 2 (a row was inserted ahead of it).
      if (calls.length === 2) return response([2], 3, 2);
      return page === 1 ? response([1, 2], 3) : response([3], 3, 2);
    });
    expect(calls).toEqual(["/orders", "/orders?page=2", "/orders", "/orders?page=2"]);
    expect(result).toEqual({ rows: [{ id: 1 }, { id: 2 }, { id: 3 }], complete: true });
  });
  it("withholds facets when the list keeps changing during both reads", async () => {
    let calls = 0;
    const result = await readCompleteOrderSummary("/orders", undefined, async (url) => {
      calls++;
      return url.includes("page=2") ? response([2], 3, 2) : response([1, 2], 3);
    });
    expect(calls).toBe(4);
    expect(result.complete).toBe(false);
    expect(result.rows).toHaveLength(2);
  });
  it("does not re-read a list longer than the page ceiling", async () => {
    let calls = 0;
    const result = await readCompleteOrderSummary("/orders", undefined, async (url) => {
      calls++;
      const page = Number(new URL(url, "http://x").searchParams.get("page") ?? 1);
      return response([page * 2 - 1, page * 2], 1000, page);
    });
    expect(calls).toBe(100);
    expect(result.complete).toBe(false);
    expect(result.rows).toHaveLength(200);
  });
});
