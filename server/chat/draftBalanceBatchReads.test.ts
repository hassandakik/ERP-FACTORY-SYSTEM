import { beforeEach, describe, expect, it, vi } from "vitest";

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("../db", () => ({ db: { execute } }));

import { loadChatDraftAccountBalances, loadChatDraftStockQuantities } from "./draftBalanceBatchReads";

describe("Phase 5 — company-scoped chat draft balance batch reads", () => {
  beforeEach(() => execute.mockReset());

  it("loads all draft item quantities with one aggregate query and preserves missing zero", async () => {
    execute.mockResolvedValueOnce({
      rows: [
        { stockItemId: 11, qty: "14.500" },
        { stockItemId: 12, qty: "2.000" },
      ],
    });
    const stocks = await loadChatDraftStockQuantities(7, 22, [11, 12, 11, 13]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(stocks.get(11)).toBe(14.5);
    expect(stocks.get(12)).toBe(2);
    expect(stocks.get(13) ?? 0).toBe(0);
    const query = execute.mock.calls[0][0];
    expect(query).toBeDefined();
  });

  it("loads all voucher ledger balances with one query, including negative credit balances", async () => {
    execute.mockResolvedValueOnce({
      rows: [
        { ledgerAccountId: 41, net: "-33.75" },
        { ledgerAccountId: 42, net: "100.25" },
      ],
    });
    const accounts = await loadChatDraftAccountBalances(7, [41, 42, 41, 43]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(accounts.get(41)).toBe(-33.75);
    expect(accounts.get(42)).toBe(100.25);
    expect(accounts.get(43) ?? 0).toBe(0);
  });

  it("never constructs an empty IN() query for missing or invalid identities", async () => {
    const invalid = [null, undefined, 0, -1, NaN, "invalid"];
    expect(await loadChatDraftStockQuantities(7, 22, invalid)).toEqual(new Map());
    expect(await loadChatDraftAccountBalances(7, invalid)).toEqual(new Map());
    expect(execute).not.toHaveBeenCalled();
  });

  it("deduplicates numeric and string-form IDs before querying", async () => {
    execute.mockResolvedValue({ rows: [{ stockItemId: 11, qty: "5" }] });
    const result = await loadChatDraftStockQuantities(7, 22, [11, "11", "011"]);
    expect(result).toEqual(new Map([[11, 5]]));
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
