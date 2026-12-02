import { describe, expect, it, vi } from "vitest";

const execute = vi.hoisted(() => vi.fn());
vi.mock("../server/db", () => ({ db: { execute } }));

import { hasIntercompanyVoucherPoliciesTable } from "../server/lib/intercompanyTradeAvailability";

// The routes refusing an explicit mirror without the table, and posting ordinary
// vouchers unmatched, are exercised over HTTP in
// tests/intercompany-normal-voucher-routes-coverage.test.ts.
describe("optional intercompany policy table on normal voucher routes", () => {
  it("does not cache absence, propagates DB failures, and starts enforcing after installation", async () => {
    execute
      .mockResolvedValueOnce({ rows: [{ present: false }] })
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValueOnce({ rows: [{ present: true }] });

    expect(await hasIntercompanyVoucherPoliciesTable()).toBe(false);
    await expect(hasIntercompanyVoucherPoliciesTable()).rejects.toThrow("database unavailable");
    expect(await hasIntercompanyVoucherPoliciesTable()).toBe(true);
    expect(await hasIntercompanyVoucherPoliciesTable()).toBe(true);
    expect(execute).toHaveBeenCalledTimes(3);
  });
});
