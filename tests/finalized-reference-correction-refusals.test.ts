/**
 * Refusals of the finalized container REF correction
 * (server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction.ts).
 *
 * Each case starts from the same finalized invoice (tests/helpers/
 * finalizedInvoiceFixture.ts), breaks one precondition, and checks the 409
 * message and that the invoice, its lines, its loaded REFs and stock are
 * exactly as before. Every world is one rolled-back transaction.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { finalizedInvoice, type FinalizedInvoice } from "./helpers/finalizedInvoiceFixture";

type Arrange = (
  w: FactoryWorld,
  inv: FinalizedInvoice
) => Promise<{ action: "add" | "remove"; ref: string; options?: Parameters<FinalizedInvoice["apply"]>[2] }>;

async function expectRefused(arrange: Arrange, message: RegExp) {
  await withFactoryWorld(async (w) => {
    const inv = await finalizedInvoice(w);
    const { action, ref, options } = await arrange(w, inv);
    const before = await inv.state();
    const response = await inv.apply(action, ref, options);
    expect(response.status, JSON.stringify(response.body)).toBe(409);
    expect(response.body.message).toMatch(message);
    expect(await inv.state()).toEqual(before);
  });
}

const addNew: Arrange = async (_w, inv) => ({
  action: "add",
  ref: (await inv.stockBale()).ref,
  options: { unitPrice: "11.00" },
});

describe("request and invoice refusals", () => {
  it.each([
    ["a short reason", { body: { reason: "abc" } }],
    ["no physical confirmation", { body: { confirmReturn: false } }],
    ["a malformed expected total", { expectedTotal: "22.001" }],
    ["no invoice", { body: { orderId: null } }],
  ])("refuses %s", async (_label, options) => {
    await expectRefused(
      async (_w, inv) => ({ action: "add", ref: (await inv.stockBale()).ref, options }),
      /Select the invoice/
    );
  });

  it("refuses an unknown invoice", async () => {
    await expectRefused(
      async (_w, inv) => ({
        action: "add",
        ref: (await inv.stockBale()).ref,
        options: { body: { orderId: 2147483000 } },
      }),
      /Invoice not found/
    );
  });

  it.each([
    ["not finalized", "status='LOADING'"],
    ["without an invoice number", "invoice_number=NULL"],
    [
      "not a container",
      "container_number=NULL, previous_status='DRAFT', loading_started_at=NULL, loading_finalized_at=NULL",
    ],
  ])("refuses an invoice %s", async (_label, change) => {
    await expectRefused(async (w, inv) => {
      await w.q(`UPDATE customer_orders SET ${change} WHERE id=$1`, [inv.orderId]);
      return addNew(w, inv);
    }, /Only finalized container invoices/);
  });

  it("refuses an invoice already in a dispatch batch", async () => {
    await expectRefused(async (w, inv) => {
      await w.q("UPDATE customer_orders SET dispatch_batch_id=1 WHERE id=$1", [inv.orderId]);
      return addNew(w, inv);
    }, /dispatch trips/);
  });

  it("refuses an invoice with an open loading-scan session", async () => {
    await expectRefused(async (w, inv) => {
      await w.q(
        `INSERT INTO factory_invoice_loading_sessions (company_id, customer_id, invoice_id, status)
        VALUES ($1,$2,$3,'OPEN')`,
        [w.companyId, inv.customerId, inv.orderId]
      );
      return addNew(w, inv);
    }, /loading-scan session/);
  });

  it.each([
    ["total", { expectedTotal: "21.00" }],
    ["quantity", { expectedQty: 3 }],
  ])("refuses a stale expected %s", async (_label, options) => {
    await expectRefused(
      async (_w, inv) => ({
        action: "add",
        ref: (await inv.stockBale()).ref,
        options: { unitPrice: "11.00", ...options },
      }),
      /Invoice changed/
    );
  });

  it("refuses an invoice with no receivable row", async () => {
    await expectRefused(async (w, inv) => {
      await w.q("DELETE FROM customer_balances WHERE reference_type='INVOICE' AND reference_id=$1", [inv.orderId]);
      return addNew(w, inv);
    }, /allocated or adjusted payments/);
  });

  it("refuses when invoice lines and loaded REFs do not reconcile", async () => {
    await expectRefused(async (w, inv) => {
      await w.q("UPDATE customer_order_lines SET qty=3 WHERE id=$1", [inv.lineId]);
      return addNew(w, inv);
    }, /do not reconcile/);
  });
});

describe("REF refusals", () => {
  it("refuses an unknown, ambiguous or deleted REF", async () => {
    await expectRefused(async () => ({ action: "add", ref: "NO-SUCH-REF" }), /not found or ambiguous/);
    await expectRefused(async (_w, inv) => {
      const first = await inv.stockBale();
      await inv.stockBale({ bale_code: first.ref.toLowerCase(), reference_number: `${first.ref}-X` });
      return { action: "add", ref: first.ref, options: { unitPrice: "11.00" } };
    }, /not found or ambiguous/);
    await expectRefused(
      async (_w, inv) => ({ action: "add", ref: (await inv.stockBale({ deleted_at: new Date() })).ref }),
      /not found or ambiguous/
    );
  });

  it("refuses a REF loaded on another active order", async () => {
    await expectRefused(async (w, inv) => {
      const bale = await inv.stockBale();
      const other = await w.one(
        `INSERT INTO customer_orders (company_id, customer_id, order_date, status, location_id)
        VALUES ($1,$2,'2026-06-02','LOADING',$3) RETURNING id`,
        [w.companyId, inv.customerId, w.locationId]
      );
      await w.q(
        `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, price_used, article_code)
        VALUES ($1,$2,$3,$4,30,11,'ART-A')`,
        [other, bale.id, bale.ref, w.locationId]
      );
      return { action: "add", ref: bale.ref, options: { unitPrice: "11.00" } };
    }, /another active order/);
  });

  it("refuses adding a REF that is loaded already or not in stock", async () => {
    await expectRefused(
      async (_w, inv) => ({ action: "add", ref: inv.bales[0].reference }),
      /already loaded or is not available/
    );
    await expectRefused(
      async (_w, inv) => ({ action: "add", ref: (await inv.stockBale({ status: "RESERVED_FOR_ORDER" })).ref }),
      /already loaded or is not available/
    );
  });

  it("refuses removing a REF that is not on the invoice or cannot return to stock", async () => {
    await expectRefused(
      async (_w, inv) => ({ action: "remove", ref: (await inv.stockBale()).ref }),
      /not on this invoice/
    );
    await expectRefused(async (w, inv) => {
      await w.q("UPDATE factory_bales SET status='RESERVED_FOR_ORDER' WHERE id=$1", [inv.bales[0].baleId]);
      return { action: "remove", ref: inv.bales[0].reference };
    }, /cannot be returned to stock/);
  });

  it("refuses removing the last REF", async () => {
    await expectRefused(async (w, inv) => {
      await w.q("DELETE FROM customer_order_bales WHERE id=$1", [inv.bales[1].orderBaleId]);
      await w.q("UPDATE customer_order_lines SET qty=1, total_weight=25, total_price=10 WHERE id=$1", [inv.lineId]);
      await w.q("UPDATE customer_orders SET total_qty_bales=1, subtotal_bales=10 WHERE id=$1", [inv.orderId]);
      return { action: "remove", ref: inv.bales[0].reference, options: { expectedQty: 1 } };
    }, /Cannot remove the last REF/);
  });

  it("refuses a REF whose stock location is missing, moved, or not linked to the container", async () => {
    await expectRefused(
      async (_w, inv) => ({ action: "add", ref: (await inv.stockBale({ erp_location_id: null })).ref }),
      /location is missing or changed/
    );
    await expectRefused(async (w, inv) => {
      const elsewhere = await w.one(
        "INSERT INTO locations (company_id, code, name) VALUES ($1,$2,'Far Yard') RETURNING id",
        [w.companyId, `${w.tag}-F`]
      );
      await w.q("UPDATE factory_bales SET erp_location_id=$2 WHERE id=$1", [inv.bales[0].baleId, elsewhere]);
      return { action: "remove", ref: inv.bales[0].reference };
    }, /location is missing or changed/);
    await expectRefused(async (w, inv) => {
      const elsewhere = await w.one(
        "INSERT INTO locations (company_id, code, name) VALUES ($1,$2,'Far Yard') RETURNING id",
        [w.companyId, `${w.tag}-G`]
      );
      return {
        action: "add",
        ref: (await inv.stockBale({ erp_location_id: elsewhere })).ref,
        options: { unitPrice: "11.00" },
      };
    }, /not at a location associated/);
  });

  it("refuses a REF without any article code", async () => {
    await expectRefused(
      async (_w, inv) => ({ action: "add", ref: (await inv.stockBale({ article_code: null })).ref }),
      /missing an article code/
    );
  });
});
