import { describe, expect, it } from "vitest";

import {
  compareBalanceRecompute,
  countBalanceRecompute,
  isEngineFile,
  measureBalanceRecompute,
} from "../scripts/audit-balance-recompute.mjs";
import { readRatchet } from "../scripts/lib/ratchets.mjs";

describe("balance recompute ratchet (audit 3.8)", () => {
  it("counts SQL sums over ledger amounts and stock values, not comments", () => {
    const source = [
      "const a = sql`SELECT SUM(CAST(COALESCE(ve.base_debit_amount, ve.debit_amount) AS numeric)) AS d`;",
      "const b = `SELECT COALESCE(SUM(ve.credit_amount), 0) FROM voucher_entries ve`;",
      "const c = `SELECT SUM(sl.total_value) FROM stock_levels sl`;",
      "// SUM(total_value) as of the date: a comment",
      "const d = `SELECT SUM(quantity) FROM x`;",
    ].join("\n");
    expect(countBalanceRecompute(source)).toEqual({ ledger: 2, stock: 1 });
  });

  it("leaves the engines and integrity diagnostics out", () => {
    expect(isEngineFile("server/services/accounting/balances/ledgerBalanceEngine.ts")).toBe(true);
    expect(isEngineFile("server/services/inventory/stock-valuation/stockValuation.ts")).toBe(true);
    expect(isEngineFile("server/services/stats/netProfitDataLoad.ts")).toBe(false);
  });

  it("fails a file that gains a sum or a new file with any", () => {
    expect(compareBalanceRecompute({ "a.ts": 2, "b.ts": 1 }, { "a.ts": 2 })).toEqual([
      { file: "b.ts", count: 1, allowed: 0 },
    ]);
    expect(compareBalanceRecompute({ "a.ts": 3 }, { "a.ts": 2 })).toEqual([{ file: "a.ts", count: 3, allowed: 2 }]);
    expect(compareBalanceRecompute({ "a.ts": 1 }, { "a.ts": 2 })).toEqual([]);
  });

  it("holds the server to its reviewed baseline", () => {
    const baseline = readRatchet("balance-recompute-ratchet") as { files: Record<string, number> };
    expect(compareBalanceRecompute(measureBalanceRecompute(), baseline.files)).toEqual([]);
  });
});
