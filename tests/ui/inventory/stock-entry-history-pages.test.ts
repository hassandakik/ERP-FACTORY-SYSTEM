import { formatDateTime } from "@/lib/format";
import { _testOnly_resetCompanyCacheScope, activateCompanyCacheScope } from "@/lib/companyCacheScope";
import {
  fetchAllStockEntryHistoryPages,
  formatHistoryDateTime,
  formatHistoryTime,
} from "@/pages/stockentryhistory/utils";

it.each(["2026-11-27T14:35:00+00:00", "2026-11-27T16:35:00+02:00", "2026-11-27T09:05:00-0530"])(
  "displays a history timestamp with an explicit timezone %s",
  (timestamp) => {
    const date = new Date(timestamp);
    expect(formatHistoryDateTime(timestamp)).toBe(formatDateTime(date));
    expect(formatHistoryTime(timestamp)).toBe(date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  }
);

describe("stock entry history detail pagination", () => {
  it("retains every page in order and preserves filters beyond 25,000 groups", async () => {
    const params = new URLSearchParams({ search: "REF", startDate: "2026-12-01" });
    const controller = new AbortController();
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const query = new URL(String(url), "http://localhost").searchParams;
      expect(query.get("search")).toBe("REF");
      expect(query.get("startDate")).toBe("2026-12-01");
      expect(query.get("limit")).toBe("250");
      expect(init?.signal).toBe(controller.signal);
      return Response.json({ items: [{ productId: Number(query.get("page")) }], totalPages: 101 });
    });
    try {
      const rows = await fetchAllStockEntryHistoryPages(params, controller.signal);
      expect(rows.map((row) => row.productId)).toEqual(Array.from({ length: 101 }, (_, i) => i + 1));
      expect(request).toHaveBeenCalledTimes(101);
      expect(params.has("page")).toBe(false);
    } finally {
      request.mockRestore();
    }
  });

  it("discards the entire result if the active company changes while decoding later pages", async () => {
    activateCompanyCacheScope(11);
    const pending = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const page = new URL(String(url), "http://localhost").searchParams.get("page");
      const response = Response.json({ items: [{ productId: Number(page) }], totalPages: 4 });
      if (page === "2") {
        const decode = response.json.bind(response);
        response.json = async () => {
          started.resolve();
          await pending.promise;
          return decode();
        };
      }
      return response;
    });
    try {
      const read = fetchAllStockEntryHistoryPages(new URLSearchParams());
      await started.promise;
      activateCompanyCacheScope(22);
      pending.resolve();
      await expect(read).rejects.toMatchObject({ name: "AbortError" });
      expect(request).toHaveBeenCalledTimes(3);
    } finally {
      pending.resolve();
      request.mockRestore();
      _testOnly_resetCompanyCacheScope();
    }
  });

  it.each([undefined, "2", -1, 1.5, Number.MAX_SAFE_INTEGER + 1, 0])(
    "rejects invalid page count %s for a nonempty result",
    async (totalPages) => {
      const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ items: [{}], totalPages }));
      try {
        await expect(fetchAllStockEntryHistoryPages(new URLSearchParams())).rejects.toThrow(
          "Invalid stock entry history response"
        );
        expect(request).toHaveBeenCalledTimes(1);
      } finally {
        request.mockRestore();
      }
    }
  );

  it("accepts an empty result with zero pages", async () => {
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ items: [], totalPages: 0 }));
    try {
      await expect(fetchAllStockEntryHistoryPages(new URLSearchParams())).resolves.toEqual([]);
      expect(request).toHaveBeenCalledTimes(1);
    } finally {
      request.mockRestore();
    }
  });

  it("stops paging when a group query is cancelled", async () => {
    const controller = new AbortController();
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      controller.abort();
      return Response.json({ items: [], totalPages: 3 });
    });
    try {
      await expect(fetchAllStockEntryHistoryPages(new URLSearchParams(), controller.signal)).rejects.toMatchObject({
        name: "AbortError",
      });
      expect(request).toHaveBeenCalledTimes(1);
    } finally {
      request.mockRestore();
    }
  });
});
