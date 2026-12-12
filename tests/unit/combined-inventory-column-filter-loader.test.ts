import { describe, expect, it } from "vitest";
import { loadCompleteCombinedInventory } from "../../client/src/pages/stockotw/loadCompleteCombinedInventory";

function makePage(page: number, pageSize: number, total = 501) {
  return {
    page, pageSize, total, totalPages: Math.ceil(total / pageSize),
    data: Array.from({ length: Math.min(pageSize, Math.max(0, total - (page - 1) * pageSize)) },
      (_, i) => ({ inventoryId: (page - 1) * pageSize + i + 1 })),
  };
}

describe("complete combined inventory for column filters", () => {
  const signal = new AbortController().signal;
  it("loads all pages rather than filtering the preview", async () => {
    let calls = 0;
    const result = await loadCompleteCombinedInventory(signal, async (page, size) => {
      calls++;
      return makePage(page, size);
    });
    expect(calls).toBe(3);
    expect(result.data).toHaveLength(501);
    expect(result.data[500]).toMatchObject({ inventoryId: 501 });
  });
  it("accepts an empty inventory", async () => {
    expect((await loadCompleteCombinedInventory(signal, async (p, s) => makePage(p, s, 0))).data).toEqual([]);
  });
  it("rejects duplicate IDs", async () => {
    await expect(loadCompleteCombinedInventory(signal, async (p, s) => {
      const result = makePage(p, s);
      if (p === 2) result.data[0].inventoryId = 1;
      return result;
    })).rejects.toThrow(/repeated row/);
  });
  it("rejects missing rows", async () => {
    await expect(loadCompleteCombinedInventory(signal, async (p, s) => {
      const result = makePage(p, s);
      if (p === 2) result.data.pop();
      return result;
    })).rejects.toThrow(/incomplete or inconsistent/);
  });
  it("rejects changing counts", async () => {
    await expect(loadCompleteCombinedInventory(signal, async (p, s) => makePage(p, s, p === 1 ? 501 : 502)))
      .rejects.toThrow(/changed during loading/);
  });
  it("rejects wrong page identities", async () => {
    await expect(loadCompleteCombinedInventory(signal, async (p, s) => ({ ...makePage(p, s), page: p + 1 })))
      .rejects.toThrow(/incomplete or inconsistent/);
  });
  it("rejects missing inventory IDs", async () => {
    await expect(loadCompleteCombinedInventory(signal, async (p, s) => ({ ...makePage(p, s, 1), data: [{}] })))
      .rejects.toThrow(/invalid or repeated row/);
  });
  it.each([null, 1, {}, { inventoryId: 0 }, { inventoryId: -1 }, { inventoryId: 1.5 }, { inventoryId: "1" }, { inventoryId: Number.MAX_SAFE_INTEGER + 1 }])(
    "rejects a malformed or invalid inventory row: %j",
    async (row) => {
      await expect(loadCompleteCombinedInventory(signal, async (p, s) => ({
        ...makePage(p, s, 1), data: [row],
      }))).rejects.toThrow(/invalid or repeated row/);
    },
  );
  it("rejects inconsistent page size or page count", async () => {
    await expect(loadCompleteCombinedInventory(signal, async (p, s) => ({
      ...makePage(p, s), pageSize: s + 1,
    }))).rejects.toThrow(/incomplete or inconsistent/);
    await expect(loadCompleteCombinedInventory(signal, async (p, s) => ({
      ...makePage(p, s), totalPages: 4,
    }))).rejects.toThrow(/incomplete or inconsistent/);
  });
  it("rejects responses arriving after cancellation", async () => {
    const controller = new AbortController();
    await expect(loadCompleteCombinedInventory(controller.signal, async (p, s) => {
      controller.abort();
      return makePage(p, s);
    })).rejects.toMatchObject({ name: "AbortError" });
  });
  it("rejects more than the supported maximum number of pages", async () => {
    await expect(loadCompleteCombinedInventory(signal, async (p, s) => makePage(p, s, 2500001)))
      .rejects.toThrow(/incomplete or inconsistent/);
  });
  it("does not fetch after cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(loadCompleteCombinedInventory(controller.signal, async () => {
      throw new Error("unexpected request");
    })).rejects.toMatchObject({ name: "AbortError" });
  });
});
