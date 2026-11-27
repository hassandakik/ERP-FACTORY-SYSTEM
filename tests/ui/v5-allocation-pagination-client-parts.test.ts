/**
 * Focused edges of the stock-allocation pagination helpers: the complete-data
 * loader with sparse or unreadable envelopes, the page-cache merge with partial
 * pages, and the scroll host fallback when the event target is not an element.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchAllV5AllocationData } from "../../client/src/lib/v5AllocationPaginationClientFetchAll";
import { mergePageCache, scrollHost } from "../../client/src/lib/v5AllocationPaginationClientHelpers";
import type { V5AllocationData } from "../../client/src/lib/v5AllocationPaginationClientTypes";

function unreadable(): Response {
  return new Response("not json", { status: 500 });
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

afterEach(() => vi.unstubAllGlobals());

describe("v5 allocation complete-data loader edges", () => {
  it("falls back to a generic message when the first page body is unreadable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => unreadable())
    );

    await expect(fetchAllV5AllocationData()).rejects.toThrow("Failed to load complete stock allocation data");
  });

  it("returns an empty single page for an envelope without rows, names or page count", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ total: 0 }))
    );

    const result = await fetchAllV5AllocationData();

    expect(result.rows).toEqual([]);
    expect(result.productNames).toEqual({});
    expect(result.totalPages).toBe(0);
    expect(result.limit).toBe(0);
  });

  it("skips later pages that carry no rows or names", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ rows: [{ articleCode: "A-1" }], productNames: { "A-1": "One" }, totalPages: 2 }))
      .mockResolvedValueOnce(json({ total: 1 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchAllV5AllocationData();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.rows).toEqual([{ articleCode: "A-1" }]);
    expect(result.productNames).toEqual({ "A-1": "One" });
    expect(result.totalPages).toBe(1);
  });
});

describe("v5 allocation page-cache merge edges", () => {
  it("merges cached pages that are missing rows or product names", () => {
    const cache = new Map<number, V5AllocationData>([
      [2, { rows: [{ articleCode: "B-1" }], total: 3, totalPages: 3 } as V5AllocationData],
      [1, { total: 3, totalPages: 3 } as V5AllocationData],
    ]);

    const merged = mergePageCache(cache, { total: 3, totalPages: 3 } as V5AllocationData);

    expect(merged.rows.map((row) => row.articleCode)).toEqual(["B-1"]);
    expect(merged.productNames).toEqual({});
    expect(merged.page).toBe(2);
    expect(merged.hasNextPage).toBe(true);
  });

  it("reports page one for an empty cache", () => {
    const merged = mergePageCache(new Map(), { total: 0, totalPages: 0 } as V5AllocationData);

    expect(merged.page).toBe(1);
    expect(merged.rows).toEqual([]);
  });
});

describe("v5 allocation scroll host", () => {
  it("uses the element that scrolled", () => {
    const panel = document.createElement("div");
    const event = new Event("scroll");
    panel.addEventListener("scroll", (scrolled) => expect(scrollHost(scrolled)).toBe(panel));
    panel.dispatchEvent(event);
  });

  it("falls back to the document scrolling element for a document-level scroll", () => {
    const scrolling = document.documentElement;
    Object.defineProperty(document, "scrollingElement", { configurable: true, value: scrolling });
    let host: HTMLElement | null | undefined;
    document.addEventListener("scroll", (event) => (host = scrollHost(event)), { once: true });
    document.dispatchEvent(new Event("scroll"));
    expect(host).toBe(scrolling);

    Object.defineProperty(document, "scrollingElement", { configurable: true, value: null });
    document.addEventListener("scroll", (event) => (host = scrollHost(event)), { once: true });
    document.dispatchEvent(new Event("scroll"));
    expect(host).toBeNull();
  });
});
