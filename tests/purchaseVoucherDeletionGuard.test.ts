import { afterEach, describe, expect, it, vi } from "vitest";
import { PgSelectBase } from "drizzle-orm/pg-core";
import { transactionOver } from "./helpers/fakeClientTransaction";
import { HttpError } from "../server/lib/httpError";
import {
  assertStandalonePurchaseVoucherDeletionTx,
  LINKED_PURCHASE_VOUCHER_DELETE_MESSAGE,
} from "../server/services/accounting/purchaseVoucherDeletionGuard";

/** A real transaction whose purchase-order lookup finds `rows`, with its select and limit watched. */
async function transaction(rows: { id: number }[]) {
  const tx = await transactionOver(() => ({ rows: rows.map((row) => [row.id]) }));
  const select = vi.spyOn(tx, "select");
  const limit = vi.spyOn(PgSelectBase.prototype, "limit");
  return { tx, select, limit };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("standalone purchase voucher deletion", () => {
  it("rejects an active source PO's purchase voucher before mutation", async () => {
    const { tx, limit } = await transaction([{ id: 22 }]);
    const action = assertStandalonePurchaseVoucherDeletionTx(tx, 17, { id: 13198, voucherType: "Purchase" });
    await expect(action).rejects.toBeInstanceOf(HttpError);
    await expect(action).rejects.toMatchObject({
      statusCode: 409,
      message: LINKED_PURCHASE_VOUCHER_DELETE_MESSAGE,
    });
    expect(limit).toHaveBeenCalledWith(1);
  });

  it("permits a standalone purchase voucher without a linked PO", async () => {
    const { tx } = await transaction([]);
    await expect(
      assertStandalonePurchaseVoucherDeletionTx(tx, 17, { id: 13198, voucherType: "Purchase" })
    ).resolves.toBeUndefined();
  });

  it("does not change other voucher deletion workflows", async () => {
    const { tx, select } = await transaction([{ id: 22 }]);
    for (const voucherType of ["Sales", "Payment", "Receipt", "Journal"]) {
      await assertStandalonePurchaseVoucherDeletionTx(tx, 17, { id: 42, voucherType });
    }
    expect(select).not.toHaveBeenCalled();
  });
});
