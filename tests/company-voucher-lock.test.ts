import { describe, expect, it, vi } from "vitest";
import { readCompanyVoucherForUpdate } from "../server/services/accounting/shared/companyVoucherLock";
import { exactVoucherReversalKey } from "../server/services/accounting/shared/exactVoucherReversalIdentity";
import type { DbTransaction } from "../server/db";

vi.mock("@shared/schema", () => ({
  vouchers: { id: "voucher_id", companyId: "company_id" },
}));
vi.mock("drizzle-orm", () => ({
  and: (...conditions: unknown[]) => conditions,
  eq: (column: string, value: unknown) => ({ column, value }),
  sql: (parts: TemplateStringsArray, ...values: unknown[]) => ({ parts: [...parts], values }),
}));

function transaction(lockedRows: unknown[], selectedRows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(selectedRows);
  const where = vi.fn(() => ({ limit }));
  const select = vi.fn().mockImplementation(() => ({ from: () => ({ where }) }));
  const execute = vi.fn().mockResolvedValue({ rows: lockedRows });
  const double: Pick<DbTransaction, "select" | "execute"> = { select, execute };
  return { tx: double as DbTransaction, execute, select, where };
}

describe("shared company voucher lock", () => {
  it("locks and rereads the requested company-owned voucher", async () => {
    const row = { id: 10, companyId: 3 };
    const harness = transaction([{ id: 10 }], [row]);
    expect(await readCompanyVoucherForUpdate(harness.tx, 3, 10)).toEqual(row);
    expect(harness.execute).toHaveBeenCalledWith({
      parts: ["SELECT id FROM vouchers WHERE id = ", " AND company_id = ", " FOR UPDATE"],
      values: [10, 3],
    });
    expect(harness.where).toHaveBeenCalledWith([
      { column: "voucher_id", value: 10 },
      { column: "company_id", value: 3 },
    ]);
  });

  it("does not read a voucher that was not locked", async () => {
    const harness = transaction([], [{ id: 10, companyId: 3 }]);
    expect(await readCompanyVoucherForUpdate(harness.tx, 3, 10)).toBeNull();
    expect(harness.select).not.toHaveBeenCalled();
  });

  it("refuses a row with a different company or voucher identity", async () => {
    for (const row of [
      { id: 10, companyId: 8 },
      { id: 11, companyId: 3 },
    ]) {
      const harness = transaction([{ id: 10 }], [row]);
      expect(await readCompanyVoucherForUpdate(harness.tx, 3, 10)).toBeNull();
    }
  });

  it("preserves persisted exact-reversal identity", () => {
    expect(exactVoucherReversalKey(3, 10)).toBe("voucher-reversal:3:10");
  });
});
