import { describe, expect, it, vi } from "vitest";
import type { DbTransaction } from "../server/db";
import { HttpError } from "../server/lib/httpError";
import {
  assertStandalonePurchaseVoucherDeletionTx,
  LINKED_PURCHASE_VOUCHER_DELETE_MESSAGE,
} from "../server/services/accounting/purchaseVoucherDeletionGuard";

function transaction(rows: { id: number }[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  const select = vi.fn().mockReturnValue({ from });
  return { tx: { select } as unknown as DbTransaction, select, where, limit };
}

describe("standalone purchase voucher deletion", () => {
  it("rejects an active source PO's purchase voucher before mutation", async () => {
    const { tx, limit } = transaction([{ id: 22 }]);
    const action = assertStandalonePurchaseVoucherDeletionTx(tx, 17, { id: 13198, voucherType: "Purchase" });
    await expect(action).rejects.toBeInstanceOf(HttpError);
    await expect(action).rejects.toMatchObject({
      statusCode: 409,
      message: LINKED_PURCHASE_VOUCHER_DELETE_MESSAGE,
    });
    expect(limit).toHaveBeenCalledWith(1);
  });

  it("permits a standalone purchase voucher without a linked PO", async () => {
    const { tx } = transaction([]);
    await expect(
      assertStandalonePurchaseVoucherDeletionTx(tx, 17, { id: 13198, voucherType: "Purchase" })
    ).resolves.toBeUndefined();
  });

  it("does not change other voucher deletion workflows", async () => {
    const { tx, select } = transaction([{ id: 22 }]);
    for (const voucherType of ["Sales", "Payment", "Receipt", "Journal"]) {
      await assertStandalonePurchaseVoucherDeletionTx(tx, 17, { id: 42, voucherType });
    }
    expect(select).not.toHaveBeenCalled();
  });
});
