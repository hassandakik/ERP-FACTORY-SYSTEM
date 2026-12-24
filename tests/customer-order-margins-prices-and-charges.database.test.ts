/**
 * What a customer order earns: its margin per line with and without cost
 * rights, current selling and production prices, and charges with
 * their vouchers.
 */
import { describe, expect, it } from "vitest";

import { ledger, loadingWithBales } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";

const orderUrl = (id: number) => `/api/factory/customer-orders/${id}`;

function product(w: FactoryWorld, code: string, extra: Record<string, unknown> = {}) {
  return rowInserter(w.one)("factory_bale_products", {
    company_id: w.companyId,
    code: `${w.tag}${code}`,
    article_code: code,
    name: `Product ${code}`,
    ...extra,
  });
}

describe("order profitability", () => {
  it("adds up the known costs, flags the unknown ones and hides them from those without cost rights", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await loadingWithBales(w, ["10.00"]);
      const insert = rowInserter(w.one);
      await product(w, "KNOWN", { production_price: "6" });
      await product(w, "NOCOST", { production_price: null });
      const url = `${orderUrl(orderId)}/profitability`;
      await w.q(`DELETE FROM customer_order_lines WHERE order_id = $1`, [orderId]);
      expect(await ok(w, "get", url)).toMatchObject({ totalSelling: 0, totalCost: 0, totalProfit: 0, lines: [] });

      const line = (article: string, qty: number, total: string) =>
        insert("customer_order_lines", {
          order_id: orderId,
          article_code: article,
          bale_name: article,
          qty,
          weight_per_bale: "25",
          total_weight: "25",
          price_per_bale: "1",
          total_price: total,
        });
      await line("KNOWN", 2, "20");
      const known = await ok(w, "get", url);
      expect(known).toMatchObject({ totalSelling: 20, totalCost: 12, totalProfit: 8, partialCostData: false });
      expect(known.lines[0]).toMatchObject({ costPerBale: 6, cost: 12, profit: 8, marginPct: 40, missingCost: false });
      expect(known.totalMarginPct).toBe(40);
      expect(known.totalProfitPctOnCost).toBeCloseTo(66.67, 2);

      await line("NOCOST", 1, "5");
      await line("UNKNOWN", 1, "3");
      const partial = await ok(w, "get", url);
      expect(partial).toMatchObject({ totalSelling: 28, totalCost: null, totalProfit: null, partialCostData: true });
      expect(partial.lines.map((row: { missingCost: boolean }) => row.missingCost).sort()).toEqual([false, true, true]);

      const manager = await w.agentFor("Manager");
      const [{ id }] = await w.q<{ id: string }>(
        `SELECT user_id AS id FROM user_company_roles WHERE company_id = $1 AND role = 'Manager'`,
        [w.companyId]
      );
      await w.q(`DELETE FROM factory_user_profiles WHERE user_id = $1`, [id]);
      await insert("factory_user_profiles", {
        company_id: w.companyId,
        user_id: id,
        display_name: "Manager",
        has_factory_access: true,
        hidden_cost_fields: "{hide_export_cost_price}",
      });
      const hidden = await manager.get(url);
      expect(hidden.status).toBe(200);
      expect(hidden.body).toMatchObject({ totalSelling: 28, totalCost: null, totalProfit: null, totalMarginPct: null });
      expect(hidden.body.lines[0]).toMatchObject({ costPerBale: null, cost: null, profit: null, marginPct: null });
      await expectReplies(w, [
        ["get", `${orderUrl(MISSING_ID)}/profitability`, null, 404],
        ["get", "/api/factory/customer-orders/x/profitability", null, 400],
      ]);
    }));
});

describe("current prices", () => {
  it("come from the catalogue, then the bale's own product, then the proforma", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId, bales } = await loadingWithBales(w, ["1", "1", "1", "1"]);
      const insert = rowInserter(w.one);
      await product(w, "ART-A", { selling_price: "11", production_price: "4.5" });
      const linked = await product(w, "LINKED", { selling_price: "22", production_price: "7" });
      const code = (row: number, article: string | null) =>
        w.q(`UPDATE customer_order_bales SET article_code = $2 WHERE id = $1`, [bales[row].orderBaleId, article]);
      await code(1, null);
      await w.q(`UPDATE factory_bales SET product_id = $2 WHERE id = $1`, [bales[1].baleId, linked]);
      await code(2, "AGREED");
      await code(3, "NOWHERE");
      const proforma = await insert("customer_proformas", {
        company_id: w.companyId,
        customer_id: customerId,
        name: "P",
      });
      await insert("customer_proforma_lines", {
        proforma_id: proforma,
        article_code: "Agreed",
        product_name: "Agreed",
        price_per_bale: "33",
      });
      await w.q(`UPDATE customer_orders SET proforma_id_used = $2 WHERE id = $1`, [orderId, proforma]);
      const prices = async () =>
        (
          await w.q<{ p: number }>(
            `SELECT price_used::float8 AS p FROM customer_order_bales WHERE order_id = $1 ORDER BY id`,
            [orderId]
          )
        ).map((row) => row.p);
      expect((await ok(w, "post", `${orderUrl(orderId)}/reprice`, {})).grandTotal).toBe("67.00");
      expect(await prices()).toEqual([11, 22, 33, 1]);
      await ok(w, "post", `${orderUrl(orderId)}/reprice-production`, {});
      expect(await prices()).toEqual([4.5, 7, 33, 1]);

      const bare = await loadingWithBales(w, []);
      await expectReplies(w, [
        ["post", `${orderUrl(bare.orderId)}/reprice`, {}, 400, "Order has no bales to reprice"],
        ["post", `${orderUrl(bare.orderId)}/reprice-production`, {}, 400, "Order has no bales to reprice"],
      ]);
      await w.q(`UPDATE customer_orders SET status = 'CANCELLED' WHERE id = $1`, [orderId]);
      await expectReplies(w, [
        ["post", `${orderUrl(orderId)}/reprice`, {}, 400, "Cannot reprice a cancelled order"],
        ["post", `${orderUrl(orderId)}/reprice-production`, {}, 400],
        ["post", `${orderUrl(MISSING_ID)}/reprice-production`, {}, 404],
      ]);
    }));
});

describe("charges on an invoiced order", () => {
  it("post to the linked account, or wait until one with their name exists", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await loadingWithBales(w, ["100"], "FINALIZED");
      const url = `${orderUrl(orderId)}/charges`;
      const income = await ledger(w, "4001", "Income");
      const posted = await ok(w, "post", url, { name: "Loading", amount: "15", ledgerAccountId: income });
      expect(posted.warning ?? null).toBeNull();
      const loose = await ok(w, "post", url, { name: "Seal", amount: "4" });
      expect(loose.warning).toContain("no ledger entry was created");
      await ok(w, "post", url, { name: "Label", amount: "2" });

      const relink = `${url}/relink-vouchers`;
      const none = await ok(w, "post", relink, {});
      expect(none).toMatchObject({ linked: 0 });
      expect(none.message).toContain("Seal, Label");
      await w.q(`UPDATE ledger_accounts SET name = ' seal ' WHERE id = $1`, [income]);
      await w.q(`UPDATE customer_orders SET container_number = 'MSKU1' WHERE id = $1`, [orderId]);
      const one = await ok(w, "post", relink, {});
      expect(one.linked).toBe(1);
      expect(one.message).toMatch(/^1 charge successfully linked.*1 skipped \(no matching account\): Label/);
      const rows = await w.q(
        `SELECT v.description AS d, v.total_amount::float8 AS a FROM customer_order_charges c
           JOIN vouchers v ON v.id = c.voucher_id WHERE c.order_id = $1 ORDER BY c.id`,
        [orderId]
      );
      expect(rows).toMatchObject([{ a: 15 }, { d: "Seal for offloaded container - MSKU1", a: 4 }]);
      await w.q(`DELETE FROM customer_order_charges WHERE order_id = $1 AND voucher_id IS NULL`, [orderId]);
      expect(await ok(w, "post", relink, {})).toMatchObject({ linked: 0 });

      const draft = await loadingWithBales(w, ["10"]);
      await expectReplies(w, [
        ["post", url, { name: "", amount: "4" }, 400],
        ["post", `${orderUrl(MISSING_ID)}/charges`, { name: "X", amount: "4" }, 404],
        ["post", `${orderUrl(MISSING_ID)}/charges/relink-vouchers`, {}, 404],
        ["post", `${orderUrl(draft.orderId)}/charges/relink-vouchers`, {}, 400, "Order is not finalized"],
      ]);
    }));
});
