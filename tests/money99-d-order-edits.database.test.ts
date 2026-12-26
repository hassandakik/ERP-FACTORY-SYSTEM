/** Purchase order edits that touch only part of the order, and voucher pages of orders that lost their link. */
import { describe, expect, it } from "vitest";

import { containerWorld } from "./helpers/money99CContainer";
import { voucherOf } from "./helpers/money99aVoucher";
import { whileFailing } from "./helpers/money99aRoute";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";

describe("a purchase order", () => {
  it("saved without changes keeps its totals and its voucher", () =>
    withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      const container = await c.container("EMPTY");
      const voucher = await voucherOf(
        w,
        [
          [c.purchases, "50", "0"],
          [c.cash, "0", "50"],
        ],
        { voucher_type: "Purchase", total_amount: "50" }
      );
      const order = await c.order(container, { voucher_id: voucher, items_total: "50" });
      await c.line(order, 10, 5);
      await ok(w, "patch", `/api/purchase-orders/${order}`, {});
      const [stored] = await w.q<{ items_total: string; total_amount: string }>(
        `SELECT p.items_total, v.total_amount FROM purchase_orders p JOIN vouchers v ON v.id = p.voucher_id WHERE p.id = $1`,
        [order]
      );
      expect([Number(stored.items_total), Number(stored.total_amount)]).toEqual([50, 50]);
    }));

  it("without a voucher carries edited charges to its container", () =>
    withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      const container = await c.container("CHARGES");
      const order = await c.order(container, { items_total: "50", surcharge: "5" });
      await c.line(order, 10, 5);
      await ok(w, "patch", `/api/purchase-orders/${order}`, { surcharge: "2", fumigation: "3" });
      const [stored] = await w.q("SELECT surcharge, fumigation FROM purchase_orders WHERE id = $1", [order]);
      expect([Number(stored.surcharge), Number(stored.fumigation)]).toEqual([2, 3]);
      const charges = await w.q<{ amount: string }>("SELECT amount FROM container_charges WHERE container_id = $1", [
        container,
      ]);
      expect(
        charges
          .map((row) => Number(row.amount))
          .filter((amount) => amount > 0)
          .sort()
      ).toEqual([2, 3]);
    }));

  it("keeps its currency when Kwacha is asked for", () =>
    withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      const container = await c.container("KWACHA");
      const dollars = await c.order(container);
      const items = [{ stockItemId: c.item, itemName: "Bales", quantity: 1, rate: 1 }];
      await expectReplies(w, [
        ["patch", `/api/purchase-orders/${dollars}`, { items, currency: "ZMW" }, 409, "Purchase currency is locked"],
      ]);
      expect(await w.q("SELECT id FROM po_line_items WHERE po_id = $1", [dollars])).toEqual([]);
    }));
});

describe("purchases of a supplier", () => {
  it("are listed over every company the owner may open", () =>
    withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      const order = await c.order(await c.container("LISTED"));
      const page = await ok(w, "get", `/api/suppliers/${c.supplier}/purchase-orders?includeAccessibleCompanies=1`);
      expect(JSON.stringify(page)).toContain(`${w.tag}PO`);
      expect(order).toBeGreaterThan(0);
      await expectReplies(w, [
        ["get", `/api/suppliers/${MISSING_ID}/purchase-orders?includeAccessibleCompanies=1`, null, 404],
      ]);
    }));

  it("open without order lines when the purchase voucher has no order", () =>
    withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      const voucher = await voucherOf(
        w,
        [
          [c.purchases, "50", "0"],
          [c.cash, "0", "50"],
        ],
        { voucher_type: "Purchase", total_amount: "50" }
      );
      const view = await ok(w, "get", `/api/vouchers/${voucher}/view-entries`);
      expect(view.lineItems ?? []).toEqual([]);
    }));
});

describe("a payment", () => {
  it("is not posted when its wallet cannot be checked", () =>
    withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      const payment = {
        voucherType: "Payment",
        voucherDate: "2026-05-04",
        paymentAccountType: "ledger",
        paymentAccountId: c.cash,
        entries: [{ accountType: "ledger", accountId: c.purchases, amount: "5" }],
      };
      const res = await whileFailing(w, /fx_agent_wallet|factory_fx/, () =>
        w.agent.post("/api/vouchers/payment-receipt").send(payment)
      );
      expect(res.status, res.text).toBeGreaterThanOrEqual(400);
      expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).toEqual([]);
    }));
});
