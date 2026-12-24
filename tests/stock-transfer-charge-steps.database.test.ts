import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { getOrCreateInventoryControlAccount } from "../server/services/accounting/inventoryControlAccount";
import { changeStockTransferChargeLifecycleTx } from "../server/services/inventory/stock-transfer-charges/stockTransferChargeLifecycle";
import type { LifecycleInput } from "../server/services/inventory/stock-transfer-charges/chargeLifecycleOrder";
import { normalizeStockTransferCharges } from "../server/services/inventory/stockTransferChargePosting";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

/** A draft order of 4 bales worth 20 from the yard (10 bales worth 50) to the shop. */
async function draftOrder(w: ReportWorld) {
  const insert = rowInserter(w.one);
  const shop = await insert("locations", { company_id: w.companyId, code: `${w.tag}S`, name: "Shop" });
  const item = await insert("stock_items", { company_id: w.companyId, code: `${w.tag}I`, name: "Shirts", uom: "BL" });
  await insert("inventory", {
    company_id: w.companyId,
    location_id: w.locationId,
    stock_item_id: item,
    quantity: 10,
    average_rate: 5,
    total_value: 50,
  });
  const voucherId = await w.voucher("Stock Transfer", "2026-01-10", { optional: true });
  const transferId = await insert("stock_transfer_vouchers", {
    voucher_id: voucherId,
    source_location_id: w.locationId,
    destination_location_id: shop,
    workflow_origin: "stock_transfer_order",
    inventory_applied: false,
  });
  await insert("stock_transfer_items", {
    transfer_id: transferId,
    stock_item_id: item,
    source_location_id: w.locationId,
    quantity: 4,
    rate: 5,
    total_amount: 20,
  });
  const control = await db.transaction((tx) => getOrCreateInventoryControlAccount(tx, w.companyId));
  const carrier = await w.ledger("Carrier", "Liability", { side: "Cr" });
  const freight = (amount: string, over: object = {}) => ({
    description: "Freight",
    debitAccountId: control.id,
    creditAccountId: carrier,
    amount,
    currency: "USD",
    fxRateToUsd: "1",
    ...over,
  });
  let request = 0;
  const expectedOrder = (optional: boolean) => ({
    voucherDate: "2026-01-10",
    destinationLocationId: shop,
    optional,
    lines: `${w.locationId}:${item}:4`,
  });
  const change = (action: LifecycleInput["action"], expectedRevision: number, over: Partial<LifecycleInput> = {}) => {
    request += 1;
    return db.transaction((tx) =>
      changeStockTransferChargeLifecycleTx(tx, {
        companyId: w.companyId,
        transferId,
        userId: w.userId,
        date: "2026-01-20",
        action,
        expectedRevision,
        requestId: `r${request}`,
        digest: `d${request}`,
        ...over,
      })
    );
  };
  const attach = (optional: boolean, keepDraft: boolean, amount = "7") =>
    change("attach", 0, { keepDraft, charges: [freight(amount)], expectedOrder: expectedOrder(optional) });
  const stock = async () => {
    const rows = await w.q<{ location_id: number; quantity: string; total_value: string }>(
      "SELECT location_id, quantity, total_value FROM inventory WHERE company_id = $1",
      [w.companyId]
    );
    return Object.fromEntries(
      rows.map((row) => [row.location_id === shop ? "shop" : "yard", [Number(row.quantity), Number(row.total_value)]])
    );
  };
  const owed = async () =>
    Number(
      (
        await w.q<{ owed: string }>(
          `SELECT coalesce(sum(e.credit_amount - e.debit_amount), 0) AS owed FROM voucher_entries e
             JOIN vouchers v ON v.id = e.voucher_id
            WHERE e.ledger_account_id = $1 AND v.deleted_at IS NULL AND NOT v.optional`,
          [carrier]
        )
      )[0].owed
    );
  /** Refused after one change that is then undone. */
  const refused = async (sql: string, params: unknown[], action: () => Promise<unknown>, message: string) => {
    await w.q("SAVEPOINT attempt");
    if (sql) await w.q(sql, params);
    await expect(action()).rejects.toThrow(message);
    await w.q("ROLLBACK TO SAVEPOINT attempt");
  };
  return {
    shop,
    item,
    voucherId,
    transferId,
    control,
    carrier,
    freight,
    expectedOrder,
    change,
    attach,
    stock,
    owed,
    refused,
  };
}

describe("charges on a stock transfer order", () => {
  it("keeps charges on a draft, replays a request, and removes them without posting", async () => {
    await withReportWorld(async (w) => {
      const o = await draftOrder(w);
      expect(await o.attach(true, true)).toEqual({ status: "draft", revision: 1 });
      const again = { requestId: "same", digest: "one", charges: [o.freight("9")] };
      expect(await o.change("save-draft", 1, again)).toEqual({ status: "draft", revision: 2 });
      expect(await o.change("save-draft", 1, again)).toMatchObject({ revision: 2, replayed: true });
      await o.refused(
        "",
        [],
        () => o.change("save-draft", 1, { ...again, digest: "two" }),
        "already has different details"
      );
      await o.refused("", [], () => o.change("save-draft", 1), "The order changed");
      await o.refused("", [], () => o.attach(true, true), "The order changed");
      await o.refused("", [], () => o.change("save-draft", 2, { charges: [] }), "needs at least one valid charge");
      const removal = "Confirm removal of all draft charges";
      await o.refused(
        "",
        [],
        () => o.change("save-draft", 2, { clearDraftCharges: true, charges: [o.freight("1")] }),
        removal
      );
      await o.refused("", [], () => o.change("revise", 2, { clearDraftCharges: true, charges: [] }), removal);
      await o.refused("", [], () => o.change("revise", 2), "Only a posted charged order");
      await o.refused("", [], () => o.change("make-optional", 2), "Only a posted order with charges");
      await o.refused("", [], () => o.change("reopen", 2), "Refresh the order to verify");
      expect(await o.change("save-draft", 2, { clearDraftCharges: true, charges: [] })).toEqual({
        status: "cleared",
        revision: 3,
      });
      await o.refused("", [], () => o.change("save-draft", 3), "Verified charge history is not available");
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [10, 50] }, 0]);
      const audit = await w.q<{ action: string }>(
        "SELECT action FROM audit_log WHERE company_id = $1 AND table_name = 'stock_transfer_charge_lifecycle' ORDER BY id",
        [w.companyId]
      );
      expect(audit.map((row) => row.action)).toEqual(["attach", "save-draft", "clear-draft-charges"]);
    });
  });

  it("posts the first charges with the stock, revises them, and takes the order back to draft", async () => {
    await withReportWorld(async (w) => {
      const o = await draftOrder(w);
      expect(await o.attach(true, false)).toMatchObject({ status: "posted", revision: 1 });
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [6, 30], shop: [4, 27] }, 7]);
      await o.refused("", [], () => o.change("finalize", 1), "This order is not a charged draft");
      await o.refused("", [], () => o.change("revise", 1, { charges: [] }), "Use Cancel posting");
      await o.refused("", [], () => o.change("revise", 1, { date: "2026-01-09" }), "cannot predate the original order");
      await o.refused(
        "UPDATE inventory SET total_value = 28 WHERE company_id = $1 AND location_id = $2",
        [w.companyId, o.shop],
        () => o.change("revise", 1, { charges: [o.freight("9")] }),
        "Destination stock changed after the charged order"
      );
      expect(await o.change("revise", 1, { charges: [o.freight("9.50")] })).toMatchObject({
        status: "posted",
        revision: 2,
      });
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [6, 30], shop: [4, 29.5] }, 9.5]);
      expect(await o.change("make-optional", 2)).toEqual({ status: "draft", revision: 3 });
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [10, 50], shop: [0, 0] }, 0]);
      expect(await o.change("finalize", 3, { clearDraftCharges: true, charges: [] })).toEqual({
        status: "cleared",
        revision: 4,
      });
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [6, 30], shop: [4, 20] }, 0]);
      expect(await o.attach(false, false, "3")).toMatchObject({ status: "posted", revision: 5 });
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [6, 30], shop: [4, 23] }, 3]);
    });
  });

  it("adds charges again after an order returned to draft and its charges were cleared", async () => {
    await withReportWorld(async (w) => {
      const o = await draftOrder(w);
      const cleared = { clearDraftCharges: true as const, charges: [] };
      await o.attach(true, false);
      expect(await o.change("make-optional", 1)).toEqual({ status: "draft", revision: 2 });
      expect(await o.change("save-draft", 2, cleared)).toEqual({ status: "cleared", revision: 3 });
      expect(await o.attach(true, false, "5")).toMatchObject({ status: "posted", revision: 4 });
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [6, 30], shop: [4, 25] }, 5]);

      await o.change("make-optional", 4);
      await o.change("save-draft", 5, cleared);
      expect(await o.attach(true, true, "6")).toEqual({ status: "draft", revision: 7 });
      expect(await o.change("save-draft", 7, cleared)).toEqual({ status: "cleared", revision: 8 });
      expect(await o.attach(true, true, "8")).toEqual({ status: "draft", revision: 9 });
      expect(await o.change("finalize", 9)).toMatchObject({ status: "posted", revision: 10 });
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [6, 30], shop: [4, 28] }, 8]);
    });
  });

  it("adds first charges to an order that was posted without any", async () => {
    await withReportWorld(async (w) => {
      const o = await draftOrder(w);
      await o.attach(true, true);
      expect(await o.change("finalize", 1, { clearDraftCharges: true, charges: [] })).toEqual({
        status: "cleared",
        revision: 2,
      });
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [6, 30], shop: [4, 20] }, 0]);
      await o.refused("", [], () => o.attach(false, true), "A posted transfer cannot become a draft");
      await o.refused(
        "UPDATE inventory SET quantity = 3 WHERE company_id = $1 AND location_id = $2",
        [w.companyId, o.shop],
        () => o.attach(false, false),
        "All transferred bales must still be on hand"
      );
      await o.refused(
        "UPDATE stock_transfer_items SET value_moved = NULL WHERE transfer_id = $1",
        [o.transferId],
        () => o.attach(false, false),
        "Exact source costs were not recorded"
      );
      expect(await o.attach(false, false, "2")).toMatchObject({ status: "posted", revision: 1 });
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [6, 30], shop: [4, 22] }, 2]);
    });
  });

  it("refuses an order that is missing, foreign, incomplete, changed or not made of bales", async () => {
    await withReportWorld(async (w) => {
      const o = await draftOrder(w);
      const attach = () => o.attach(true, true);
      await o.refused(
        "",
        [],
        () => o.change("attach", 0, { transferId: 2_000_000_000 }),
        "Stock Transfer Order not found"
      );
      await o.refused(
        "UPDATE vouchers SET deleted_at = now() WHERE id = $1",
        [o.voucherId],
        attach,
        "Stock Transfer Order not found"
      );
      const transfer = (statement: string, message: string) => o.refused(statement, [o.transferId], attach, message);
      await transfer(
        "UPDATE stock_transfer_vouchers SET workflow_origin = 'stock_transfer' WHERE id = $1",
        "This is not a charged Stock Transfer Order"
      );
      await transfer(
        "UPDATE stock_transfer_vouchers SET inventory_applied = true WHERE id = $1",
        "The order changed or already has charges"
      );
      const line = (sql: string, message: string) => o.refused(sql, [o.transferId], attach, message);
      await line("DELETE FROM stock_transfer_items WHERE transfer_id = $1", "This order has no stock lines");
      await line(
        "UPDATE stock_transfer_items SET source_location_id = NULL WHERE transfer_id = $1",
        "An original source location is missing"
      );
      await line(
        "UPDATE stock_transfer_items SET quantity = 5 WHERE transfer_id = $1",
        "The order changed or already has charges"
      );
      await o.refused("UPDATE stock_items SET uom = 'KG' WHERE id = $1", [o.item], attach, "must still be a bale item");
      await o.refused(
        "UPDATE stock_items SET deleted_at = now() WHERE id = $1",
        [o.item],
        attach,
        "must still be a bale item"
      );
      for (const type of ["supplier_partner", "retail"])
        await o.refused(
          `UPDATE companies SET company_type = '${type}' WHERE id = $1`,
          [w.companyId],
          attach,
          "does not support manual Stock Transfer Order charges"
        );
      const first = "Provide the first charges and the original order details";
      await o.refused("", [], () => o.change("attach", 1, { keepDraft: true, charges: [o.freight("1")] }), first);
      await o.refused("", [], () => o.change("attach", 0, { keepDraft: true, charges: [] }), first);
      await o.refused("", [], () => o.change("attach", 0, { charges: [o.freight("1")] }), first);
      const asset = await w.ledger("Till", "Cash");
      for (const [over, message] of [
        [{ creditAccountId: asset }, "each credit must be an active liability in that company"],
        [{ debitAccountId: asset }, "Select Stock in Hand."],
      ] as const)
        await o.refused(
          "",
          [],
          () =>
            o.change("attach", 0, {
              keepDraft: true,
              charges: [o.freight("1", over)],
              expectedOrder: o.expectedOrder(true),
            }),
          message
        );
      expect([await o.stock(), await o.owed()]).toEqual([{ yard: [10, 50] }, 0]);
    });
  });
});

describe("checking a transfer charge", () => {
  const charge = {
    description: " Freight ",
    debitAccountId: 1,
    creditAccountId: 2,
    amount: "100",
    currency: "USD",
    fxRateToUsd: "",
  };

  it("trims the text and converts at the entered historical rate", () => {
    expect(
      normalizeStockTransferCharges([
        charge,
        { ...charge, currency: "LBP", amount: "895000", fxRateToUsd: "0.0000111732" },
      ])
    ).toMatchObject([
      { description: "Freight", amountUsd: "100.00", fxRateToUsd: "1" },
      { currency: "LBP", amountUsd: "10.00" },
    ]);
  });

  it.each([
    [{ description: "  " }, "Enter a description"],
    [{ description: "x".repeat(251) }, "Enter a description"],
    [{ creditAccountId: 1 }, "Enter a description"],
    [{ creditAccountId: 0 }, "Enter a description"],
    [{ debitAccountId: 1.5 }, "Enter a description"],
    [{ currency: "XXX", fxRateToUsd: "1" }, "Enter a description"],
    [{ amount: "-1" }, "Enter a description"],
    [{ currency: "CFA", fxRateToUsd: "" }, "Enter a description"],
    [{ amount: "0" }, "positive, supported USD equivalent"],
    [{ amount: "0.001" }, "positive, supported USD equivalent"],
    [{ currency: "LBP", fxRateToUsd: "0" }, "positive, supported USD equivalent"],
    [{ amount: "1000000000000" }, "positive, supported USD equivalent"],
  ])("refuses %o", (over, message) => {
    expect(() => normalizeStockTransferCharges([{ ...charge, ...over }])).toThrow(message);
  });
});
