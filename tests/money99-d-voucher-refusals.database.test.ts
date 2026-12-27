/** Voucher, transfer and adjustment edits that are refused, or that fail half way: the reply says so and nothing is stored. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { restoreRepointedLinesTx } from "../server/services/stock/merge/repointDocumentLines";
import { registerCentralStockTransferDeleteRoutes } from "../server/routes/vouchers/centralStockTransferDeleteRoute";
import { registerExactStockAdjustmentLifecycleRoutes } from "../server/routes/vouchers/exactStockAdjustmentLifecycleRoute";
import { registerExactStockTransferEditRoute } from "../server/routes/vouchers/exactStockTransferEditRoute";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence, linesOf, voucherOf, ledgerOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID } from "./helpers/routeReplies";

const DAY = "2026-05-04";
const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
const said = (res: { status: number; body: { message?: string } }) => [res.status, res.body.message];

/** A posted transfer of 2 items from the world's location to a shop. */
async function transferred(w: FactoryWorld) {
  const s = await stockRows(w);
  const [item, shop] = [await s.item("Bale"), await s.place("Shop")];
  await s.hold(w.locationId, item, "10", "5", "50");
  const voucher = await s.voucher("Stock Transfer", { total_amount: "10", optional: false });
  const transfer = await s.insert("stock_transfer_vouchers", {
    voucher_id: voucher,
    source_location_id: w.locationId,
    destination_location_id: shop,
    inventory_applied: true,
  });
  await s.insert("stock_transfer_items", {
    transfer_id: transfer,
    source_location_id: w.locationId,
    stock_item_id: item,
    quantity: "2",
    rate: "5",
    total_amount: "10",
  });
  const lines = () =>
    w.q("SELECT stock_item_id, quantity::float8 AS quantity FROM stock_transfer_items WHERE transfer_id = $1", [
      transfer,
    ]);
  return { s, item, shop, voucher, transfer, lines };
}

describe("a posted stock transfer", () => {
  it("is not edited with a missing item or without lines", () =>
    erp(async (w) => {
      const { item, shop, voucher, lines } = await transferred(w);
      const edit = (items: object[]) =>
        routeAlone(w, registerExactStockTransferEditRoute)
          .patch(`/api/vouchers/${voucher}/transfer`)
          .send({ destinationLocationId: shop, sourceLocationId: w.locationId, items });
      const line = { quantity: 1, rate: 5 };
      expect(said(await edit([{ ...line, stockItemId: MISSING_ID }]))).toEqual([400, "Stock item not found"]);
      expect(said(await edit([{ ...line, stockItemId: item, quantity: "none" }]))).toEqual([
        400,
        "Invalid stock transfer data",
      ]);
      expect(await lines()).toEqual([{ stock_item_id: item, quantity: 2 }]);
    }));

  it("stays when its deletion fails half way", () =>
    erp(async (w) => {
      const { voucher, lines } = await transferred(w);
      const res = await whileFailing(w, /stock_transfer_items/, () =>
        routeAlone(w, registerCentralStockTransferDeleteRoutes).delete(`/api/vouchers/${voucher}`)
      );
      expect(res.status).toBe(500);
      expect(await lines()).toHaveLength(1);
      expect(await w.q("SELECT deleted_at FROM vouchers WHERE id = $1", [voucher])).toEqual([{ deleted_at: null }]);
    }));

  it("and its revisions refuse a value that is not a number", () =>
    erp(async (w) => {
      const { transfer } = await transferred(w);
      const res = await w.agent.post(`/api/stock-transfers/${transfer}/revisions`).send({ items: [], note: null });
      expect(res.status).toBe(400);
      expect(await w.q("SELECT id FROM stock_transfer_revisions WHERE transfer_id = $1", [transfer])).toEqual([]);
    }));
});

describe("a stock adjustment", () => {
  it("is not edited with values that are not amounts", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale");
      const { voucher_id, line_id } = await s.adjustment("Decrease", { item, quantity: "2", rate: "5", total: "10" });
      const res = await routeAlone(w, registerExactStockAdjustmentLifecycleRoutes)
        .patch(`/api/vouchers/${voucher_id}/adjustment`)
        .send({ locationId: w.locationId, items: [{ stockItemId: item, quantity: "none", rate: 5 }] });
      expect(said(res)).toEqual([400, "Invalid stock adjustment data"]);
      const stored = "SELECT quantity::float8 AS quantity FROM stock_adjustment_items WHERE id = $1";
      expect(await w.q(stored, [line_id])).toEqual([{ quantity: 2 }]);
    }));
});

describe("charges on a stock transfer order", () => {
  it("need a request ID and one positive quantity for each source and item at another location", () =>
    erp(async (w) => {
      const { s, item, shop } = await transferred(w);
      const other = await s.item("Sack");
      const posting = {
        debitAccountId: await ledgerOf(w, "TRUCK", "Expense"),
        creditAccountId: await ledgerOf(w, "TILL", "Cash"),
      };
      const order = (items: object[], clientRequestId?: string) => ({
        voucherDate: DAY,
        sourceLocationId: w.locationId,
        destinationLocationId: shop,
        items,
        charges: [{ description: "Truck", amount: "5", currency: "USD", fxRateToUsd: "1", ...posting }],
        ...(clientRequestId && { clientRequestId }),
      });
      const line = (stockItemId: number, quantity: number) => ({ stockItemId, quantity, rate: 5 });
      const url = "/api/stock-transfer-orders";
      const rule = "Use one positive bale quantity for each source and item, at a different destination.";
      const before = await w.q("SELECT count(*)::int AS n FROM stock_transfer_vouchers");
      await expectReplies(w, [
        ["post", url, order([line(item, 1)]), 400, "A request ID is required when posting stock transfer charges."],
        ["post", url, order([line(other, 1), line(item, 0)], "r1"), 400, rule],
        ["post", url, order([line(item, 1), line(item, 1)], "r2"), 400, rule],
      ]);
      expect(await w.q("SELECT count(*)::int AS n FROM stock_transfer_vouchers")).toEqual(before);
    }));
});

describe("a voucher", () => {
  it("keeps its lines when the transfer check of an edit cannot run", () =>
    erp(async (w) => {
      const [rent, till] = [await ledgerOf(w, "RENT", "Expense"), await ledgerOf(w, "TILL", "Cash")];
      const voucher = await voucherOf(w, [
        [rent, "10", "0"],
        [till, "0", "10"],
      ]);
      const before = await linesOf(w, voucher);
      const [entry] = await w.q<{ id: number }>("SELECT id FROM voucher_entries WHERE voucher_id = $1 ORDER BY id", [
        voucher,
      ]);
      const answers = await whileFailing(w, /inter_company_transfers/, async () => [
        await w.agent.patch(`/api/vouchers/${voucher}`).send({ voucherDate: "2026-06-01" }),
        await w.agent.patch(`/api/voucher-entries/${entry.id}`).send({ debitAmount: "12" }),
      ]);
      expect(answers.map((res) => res.status)).toEqual([500, 500]);
      expect(await linesOf(w, voucher)).toEqual(before);
    }));

  it("of an old purchase without an order still opens with its lines", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const voucher = await s.voucher("Purchase", { currency: "USD", optional: false });
      const res = await w.agent.get(`/api/vouchers/${voucher}/entries`);
      expect(res.status).toBe(200);
    }));
});

describe("undoing an item merge", () => {
  it("gives the merged item only the lines that were moved from it", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const [kept, merged] = [await s.item("Kept"), await s.item("Merged")];
      const line = { quantity: "1", rate: "5", total: "5" };
      const moved = await s.adjustment("Increase", { item: kept, ...line });
      const own = await s.adjustment("Increase", { item: kept, ...line });
      await db.transaction((tx) =>
        restoreRepointedLinesTx(tx, kept, merged, {
          stock_adjustment_items: [moved.line_id, "x"],
          stock_transfer_items: [],
        })
      );
      const rows = "SELECT id, stock_item_id FROM stock_adjustment_items WHERE id = ANY($1) ORDER BY id";
      expect(await w.q(rows, [[moved.line_id, own.line_id]])).toEqual([
        { id: moved.line_id, stock_item_id: merged },
        { id: own.line_id, stock_item_id: kept },
      ]);
    }));
});

describe("the receipt of a transport charge between companies", () => {
  it("is not revalued when its offload cannot be read", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const voucher = await s.voucher("Receipt", { source_module: "INTERCOMPANY_CONTAINER" });
      const url = `/api/vouchers/${voucher}/payment-receipt`;
      await expectReplies(w, [
        [
          "patch",
          url,
          {},
          409,
          "The paired cash vouchers are immutable. Reverse both company vouchers together from the linked payment history.",
        ],
      ]);
      await asStoredEvidence(w, () =>
        w.q(
          "INSERT INTO intercompany_receipt_local_charge_vouchers (voucher_id, destination_company_id, kind, trade_id, position, amount) VALUES ($1, $2, 'transport', 1, 1, 5)",
          [voucher, w.companyId]
        )
      );
      const edit = {
        voucherType: "Payment",
        voucherDate: DAY,
        paymentAccountType: "ledger",
        paymentAccountId: 1,
        entries: [{ accountType: "ledger", accountId: 2, amount: "5" }],
      };
      const lost = await whileFailing(w, /intercompany_trades/, () => w.agent.patch(url).send(edit));
      expect([lost.status, lost.body.code]).toEqual([409, "TRANSPORT_RECONCILIATION"]);
      expect(await linesOf(w, voucher)).toEqual([]);
    }));
});
