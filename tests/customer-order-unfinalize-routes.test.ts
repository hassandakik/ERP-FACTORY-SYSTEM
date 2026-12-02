/**
 * Customer order invoice reversal and bale-status repair over HTTP against
 * PostgreSQL, each case in one rolled-back transaction (withFactoryWorld).
 *
 * POST /api/factory/customer-orders/:id/unfinalize reverts a FINALIZED
 * invoice: it removes the SALE receivable, retires linked and legacy charge
 * vouchers, returns SOLD bales to the order and restores the workflow status
 * the order came from. Any refusal (unknown order, not finalized, payments
 * recorded) must leave the invoice exactly as it was.
 *
 * POST /api/factory/customer-orders/:id/force-sync-bale-status marks a
 * previously invoiced order's bales SOLD, for admins only.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const unfinalize = (w: FactoryWorld, id: number, body: Record<string, unknown> = {}) =>
  w.agent.post(`/api/factory/customer-orders/${id}/unfinalize`).send(body);
const forceSync = (w: FactoryWorld, id: number) =>
  w.agent.post(`/api/factory/customer-orders/${id}/force-sync-bale-status`).send({});

interface OrderFields {
  status?: string;
  invoice?: string | null;
  previousStatus?: string | null;
  loadingStarted?: boolean;
}

async function order(w: FactoryWorld, fields: OrderFields = {}) {
  const customerId = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Unfinalize Customer') RETURNING id`,
    [w.companyId, `${w.tag}C${Math.random().toString(36).slice(2, 7)}`]
  );
  const invoice =
    fields.invoice === undefined ? `INV-${w.tag}-${Math.random().toString(36).slice(2, 6)}` : fields.invoice;
  const id = await w.one(
    `INSERT INTO customer_orders (company_id, customer_id, order_date, status, invoice_number, previous_status, loading_started_at, grand_total)
     VALUES ($1, $2, '2026-10-01', $3, $4, $5, $6, 100) RETURNING id`,
    [
      w.companyId,
      customerId,
      fields.status ?? "FINALIZED",
      invoice,
      fields.previousStatus ?? null,
      fields.loadingStarted ? new Date() : null,
    ]
  );
  return { id, customerId, invoice };
}

async function bale(w: FactoryWorld, orderId: number, status: string) {
  const ref = `${w.tag}B${Math.random().toString(36).slice(2, 8)}`;
  const baleId = await w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, status, erp_location_id)
     VALUES ($1, $2, $2, 50, $3, $4) RETURNING id`,
    [w.companyId, ref, status, w.locationId]
  );
  await w.q(
    `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, price_used, weight)
     VALUES ($1, $2, $3, $4, 10, 50)`,
    [orderId, baleId, ref, w.locationId]
  );
  return baleId;
}

async function orderStatus(w: FactoryWorld, id: number) {
  return (await w.q<{ status: string }>(`SELECT status FROM customer_orders WHERE id = $1`, [id]))[0]?.status;
}

async function baleStatus(w: FactoryWorld, id: number) {
  return (await w.q<{ status: string }>(`SELECT status FROM factory_bales WHERE id = $1`, [id]))[0]?.status;
}

function saleBalance(w: FactoryWorld, o: { id: number; customerId: number }, type = "SALE") {
  return w.one(
    `INSERT INTO customer_balances (company_id, customer_id, transaction_date, transaction_type, reference_id, reference_type,
       debit_amount, credit_amount, balance, currency)
     VALUES ($1, $2, '2026-10-01', $3, $4, 'INVOICE', 100, 0, 100, 'USD') RETURNING id`,
    [w.companyId, o.customerId, type, o.id]
  );
}

function chargeVoucher(w: FactoryWorld, number: string) {
  return w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, currency, source_module)
     VALUES ($1, $2, 'Journal', '2026-10-01', 5, 'USD', 'FACTORY') RETURNING id`,
    [w.companyId, number]
  );
}

const live = async (w: FactoryWorld, id: number) =>
  (await w.q(`SELECT 1 FROM vouchers WHERE id = $1 AND deleted_at IS NULL`, [id])).length === 1;

describe("reverting a finalized invoice", () => {
  it("removes the receivable, retires charge vouchers, returns bales and restores the loading workflow", async () => {
    await withFactoryWorld(async (w) => {
      const o = await order(w, { previousStatus: "LOADING" });
      const sold = await bale(w, o.id, "SOLD");
      await saleBalance(w, o);
      const linked = await chargeVoucher(w, `CHARGE-LINKED-${w.tag}`);
      const charge = await w.one(
        `INSERT INTO customer_order_charges (order_id, name, amount, voucher_id) VALUES ($1, 'Freight', 5, $2) RETURNING id`,
        [o.id, linked]
      );
      const legacy = await chargeVoucher(w, `CHARGE-${o.invoice}-1`);
      await w.q(
        `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, reference_id, description, currency_code, amount_currency, amount_usd)
         VALUES ($1, '2026-10-01', 'INVOICE', $2, 'Invoice', 'USD', 100, 100)`,
        [w.companyId, o.id]
      );

      const res = await unfinalize(w, o.id, { txDate: "2026-10-05" });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: "Invoice reverted successfully", restoredTo: "LOADING" });

      expect(await orderStatus(w, o.id)).toBe("LOADING");
      expect((await w.q(`SELECT invoice_number FROM customer_orders WHERE id = $1`, [o.id]))[0].invoice_number).toBe(
        o.invoice
      );
      expect(await baleStatus(w, sold)).toBe("RESERVED_FOR_ORDER");
      expect(
        await w.q(`SELECT 1 FROM customer_balances WHERE reference_id = $1 AND reference_type = 'INVOICE'`, [o.id])
      ).toEqual([]);
      expect([await live(w, linked), await live(w, legacy)]).toEqual([false, false]);
      expect(
        (await w.q(`SELECT voucher_id FROM customer_order_charges WHERE id = $1`, [charge]))[0].voucher_id
      ).toBeNull();
      const daybook = await w.q<{ tx_type: string; tx_date: string; description: string }>(
        `SELECT tx_type, to_char(tx_date, 'YYYY-MM-DD') AS tx_date, description FROM factory_daybook_entries
          WHERE company_id = $1 AND reference_id = $2`,
        [w.companyId, o.id]
      );
      expect(daybook).toEqual([
        {
          tx_type: "INVOICE_REVERTED",
          tx_date: "2026-10-05",
          description: `Invoice ${o.invoice} reverted to LOADING – Unfinalize Customer`,
        },
      ]);
    });
  });

  it("restores DRAFT or LOADING from legacy evidence when no previous status was recorded", async () => {
    await withFactoryWorld(async (w) => {
      const cases: [OrderFields, string][] = [
        [{ previousStatus: "DRAFT" }, "DRAFT"],
        [{ loadingStarted: true }, "LOADING"],
        [{ invoice: null }, "DRAFT"],
      ];
      for (const [fields, expected] of cases) {
        const o = await order(w, fields);
        const res = await unfinalize(w, o.id);
        expect(res.status).toBe(200);
        expect(res.body.restoredTo).toBe(expected);
        expect(await orderStatus(w, o.id)).toBe(expected);
      }
    });
  });

  it("refuses unknown, unfinalized and paid invoices and changes nothing", async () => {
    await withFactoryWorld(async (w) => {
      const missing = await unfinalize(w, 2147480000);
      expect([missing.status, missing.body.message]).toEqual([400, "Order not found"]);

      const draft = await order(w, { status: "DRAFT" });
      const notFinal = await unfinalize(w, draft.id);
      expect([notFinal.status, notFinal.body.message]).toEqual([400, "Only FINALIZED orders can be reverted"]);

      const paid = await order(w);
      const sold = await bale(w, paid.id, "SOLD");
      await saleBalance(w, paid);
      await saleBalance(w, paid, "PAYMENT");
      const res = await unfinalize(w, paid.id);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/payments recorded/);
      expect(await orderStatus(w, paid.id)).toBe("FINALIZED");
      expect(await baleStatus(w, sold)).toBe("SOLD");
      expect(
        await w.q(`SELECT transaction_type FROM customer_balances WHERE reference_id = $1 ORDER BY id`, [paid.id])
      ).toEqual([{ transaction_type: "SALE" }, { transaction_type: "PAYMENT" }]);
    });
  });
});

describe("force-syncing bale status", () => {
  it("marks unsold bales of an invoiced order SOLD and counts only the changes", async () => {
    await withFactoryWorld(async (w) => {
      const o = await order(w, { status: "VERIFIED" });
      const reserved = await bale(w, o.id, "RESERVED_FOR_ORDER");
      const already = await bale(w, o.id, "SOLD");
      const res = await forceSync(w, o.id);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: "1 bale(s) marked as SOLD", updated: 1, total: 2 });
      expect([await baleStatus(w, reserved), await baleStatus(w, already)]).toEqual(["SOLD", "SOLD"]);
    });
  });

  it("refuses unknown, uninvoiced, wrong-status and empty orders", async () => {
    await withFactoryWorld(async (w) => {
      expect((await forceSync(w, 2147480000)).status).toBe(404);
      const draft = await order(w, { status: "DRAFT" });
      const pending = await bale(w, draft.id, "RESERVED_FOR_ORDER");
      expect((await forceSync(w, draft.id)).body.message).toMatch(/VERIFIED or FINALIZED/);
      expect(await baleStatus(w, pending)).toBe("RESERVED_FOR_ORDER");
      const uninvoiced = await order(w, { invoice: null });
      expect((await forceSync(w, uninvoiced.id)).body.message).toMatch(/invoice number/);
      const empty = await order(w);
      const res = await forceSync(w, empty.id);
      expect([res.status, res.body.message]).toEqual([400, "Order has no bales"]);
    });
  });

  it("refuses non-admin roles without touching bales", async () => {
    await withFactoryWorld(async (w) => {
      const o = await order(w);
      const reserved = await bale(w, o.id, "RESERVED_FOR_ORDER");
      const accountant = await w.agentFor("Accountant");
      const res = await accountant.post(`/api/factory/customer-orders/${o.id}/force-sync-bale-status`).send({});
      expect(res.status).toBe(403);
      expect(await baleStatus(w, reserved)).toBe("RESERVED_FOR_ORDER");
    });
  });
});
