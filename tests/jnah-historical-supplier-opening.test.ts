import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readJnahHistoricalSupplierOpening } from "../server/services/accounting/balances/readJnahHistoricalSupplierOpening";

const execute = vi.fn<(query: SQL) => Promise<readonly { amount: string }[]>>();

describe("JNAH historical supplier opening", () => {
  beforeEach(() => {
    execute = vi.spyOn(db, "execute");
  });
  afterEach(() => execute.mockRestore());

  it("restores the audited opening only before the dated replacement vouchers", async () => {
    execute.mockResolvedValue([{ amount: "43155.00" }]);
    expect(await readJnahHistoricalSupplierOpening(17, "2026-11-30", execute)).toBe(43155);
    const { sql, params } = new PgDialect().sqlToQuery(execute.mock.calls[0][0]);
    expect(params).toEqual([17]);
    expect(sql).toContain("JNAH-17-SETTLEMENT-20261201");
    expect(sql).toContain("COALESCE(purchase.effective_date,purchase.voucher_date)='2026-12-01'");

    for (const [company, day] of [
      [17, "2026-12-01"],
      [17, null],
      [18, "2026-11-30"],
    ] as const) {
      expect(await readJnahHistoricalSupplierOpening(company, day, execute)).toBe(0);
    }
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("uses the current master when audited replacement evidence is absent or ambiguous", async () => {
    execute.mockResolvedValueOnce([]);
    execute.mockResolvedValueOnce([{ amount: "43155.00" }, { amount: "43155.00" }]);
    expect(await readJnahHistoricalSupplierOpening(17, "2026-11-30", execute)).toBe(0);
    expect(await readJnahHistoricalSupplierOpening(17, "2026-11-30", execute)).toBe(0);
  });
});
