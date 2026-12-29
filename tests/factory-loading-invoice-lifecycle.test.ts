/**
 * The loading → invoice → revert lifecycle over HTTP in a rolled-back world:
 * Validate Loading saves the business loading date and remembers that the
 * order came through Loading; returning to Loading keeps that date and only an
 * explicit override changes it; Customer Orders analytics dates and filters
 * orders by it; finalizing keeps the origin, and reverting the invoice returns
 * to that origin (Loading or Draft, with a legacy fallback) while keeping the
 * invoice number, removing the receivable, retiring and unlinking the charge
 * vouchers and putting the bales back on the order. A paid invoice or one that
 * is not finalized is refused unchanged.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;
const base = (orderId: number) => `/api/factory/customer-orders/${orderId}`;

async function order(
  w: FactoryWorld,
  status: string,
  extra: { previous?: string | null; loadingStarted?: boolean } = {}
) {
  const customerId = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Lifecycle Buyer') RETURNING id`,
    [w.companyId, `${w.tag}C${++seq}`]
  );
  const orderId = await w.one(
    `INSERT INTO customer_orders (company_id, customer_id, order_date, status, location_id, previous_status,
       loading_started_at)
     VALUES ($1, $2, '2026-01-02', $3, $4, $5, CASE WHEN $6::boolean THEN '2026-01-02 09:00'::timestamp END)
     RETURNING id`,
    [w.companyId, customerId, status, w.locationId, extra.previous ?? null, extra.loadingStarted ?? false]
  );
  const reference = `${w.tag}B${++seq}`;
  const baleId = await w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, article_code, product_name, weight_kg,
       cost_per_kg, total_cost, status, erp_location_id)
     VALUES ($1, $2, $2, 'ART-L', 'Rags', 30, 0.5, 15, 'RESERVED_FOR_ORDER', $3) RETURNING id`,
    [w.companyId, reference, w.locationId]
  );
  await w.q(
    `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, price_used, article_code, bale_name)
     VALUES ($1, $2, $3, $4, 30, 40, 'ART-L', 'Rags')`,
    [orderId, baleId, reference, w.locationId]
  );
  return { orderId, customerId, baleId };
}

const row = async (w: FactoryWorld, orderId: number) =>
  (
    await w.q(
      `SELECT status, previous_status, invoice_number, to_char(loading_finalized_at, 'YYYY-MM-DD') AS loading_date
       FROM customer_orders WHERE id = $1`,
      [orderId]
    )
  )[0];
const baleStatus = async (w: FactoryWorld, baleId: number) =>
  (await w.q(`SELECT status FROM factory_bales WHERE id = $1`, [baleId]))[0].status;
const saleRows = async (w: FactoryWorld, orderId: number) =>
  (
    await w.q(
      `SELECT count(*)::int AS n FROM customer_balances
       WHERE company_id = $1 AND reference_id = $2 AND reference_type = 'INVOICE' AND transaction_type = 'SALE'`,
      [w.companyId, orderId]
    )
  )[0].n;

describe("factory loading to invoice lifecycle", () => {
  it("keeps the business loading date through Return to Loading unless it is deliberately changed", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await order(w, "LOADING");
      const first = await w.agent.post(`${base(orderId)}/finalize-loading`).send({ txDate: "2026-03-05" });
      expect(first.status, first.text).toBe(200);
      expect(await row(w, orderId)).toMatchObject({
        status: "VERIFIED",
        previous_status: "LOADING",
        loading_date: "2026-03-05",
      });

      const reopened = await w.agent.post(`${base(orderId)}/return-to-loading`).send({});
      expect(reopened.status, reopened.text).toBe(200);
      expect(await row(w, orderId)).toMatchObject({ status: "LOADING", loading_date: "2026-03-05" });

      // A resubmission that carries today's date does not move the original date...
      await w.agent.post(`${base(orderId)}/finalize-loading`).send({ txDate: "2026-03-20" });
      expect((await row(w, orderId)).loading_date).toBe("2026-03-05");
      await w.agent.post(`${base(orderId)}/return-to-loading`).send({});
      // ...but an explicit correction does.
      const corrected = await w.agent
        .post(`${base(orderId)}/finalize-loading`)
        .send({ txDate: "2026-03-21", overrideLoadingDate: true });
      expect(corrected.status, corrected.text).toBe(200);
      expect((await row(w, orderId)).loading_date).toBe("2026-03-21");
    }));

  it("dates and filters Customer Orders analytics by the saved loading date", () =>
    withFactoryWorld(async (w) => {
      const loaded = await order(w, "LOADING");
      await w.agent.post(`${base(loaded.orderId)}/finalize-loading`).send({ txDate: "2026-03-05" });
      // Reopened and verified again on 20 March: the loading date stays 5 March.
      await w.agent.post(`${base(loaded.orderId)}/return-to-loading`).send({});
      await w.agent.post(`${base(loaded.orderId)}/finalize-loading`).send({ txDate: "2026-03-20" });
      // A finalized order without a loading date falls back to its verification day.
      const direct = await order(w, "FINALIZED");
      await w.q(
        `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, reference_table, reference_id)
         VALUES ($1, '2026-02-10', 'ORDER_VERIFIED', 'Verified', 'customer_orders', $2)`,
        [w.companyId, direct.orderId]
      );

      const analytics = async (startDate: string, endDate: string) => {
        const res = await w.agent.get("/api/factory/analytics/customer-orders").query({ startDate, endDate });
        expect(res.status, res.text).toBe(200);
        return res.body.rows.flatMap((customer: { orders: Array<{ orderId: number; orderDate: string }> }) =>
          customer.orders.map((o) => [o.orderId, String(o.orderDate).slice(0, 10)])
        );
      };
      expect(await analytics("2026-03-01", "2026-03-10")).toEqual([[loaded.orderId, "2026-03-05"]]);
      expect(await analytics("2026-03-15", "2026-03-31")).toEqual([]);
      expect(await analytics("2026-02-01", "2026-02-28")).toEqual([[direct.orderId, "2026-02-10"]]);
      // The order date itself (2 January) no longer places either order.
      expect(await analytics("2026-01-01", "2026-01-31")).toEqual([]);
    }));

  it("reverts a finalized loading invoice back to Loading and undoes its accounting", () =>
    withFactoryWorld(async (w) => {
      const { orderId, baleId } = await order(w, "LOADING");
      const ledger = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, active)
         VALUES ($1, $2::varchar, $2::text, 'Income', '0', TRUE) RETURNING id`,
        [w.companyId, `${w.tag}FRT`]
      );
      const chargeId = await w.one(
        `INSERT INTO customer_order_charges (order_id, name, amount, charge_type, ledger_account_id)
         VALUES ($1, 'Freight', 25, 'OTHER', $2) RETURNING id`,
        [orderId, ledger]
      );
      await w.agent.post(`${base(orderId)}/finalize-loading`).send({ txDate: "2026-03-05" });
      const finalized = await w.agent.post(`${base(orderId)}/finalize`).send({});
      expect(finalized.status, finalized.text).toBe(200);
      const invoiceNumber = (await row(w, orderId)).invoice_number;
      expect(await row(w, orderId)).toMatchObject({ status: "FINALIZED", previous_status: "LOADING" });
      expect(invoiceNumber).toBeTruthy();
      expect(await baleStatus(w, baleId)).toBe("SOLD");
      expect(await saleRows(w, orderId)).toBe(1);
      const [{ voucher_id: voucherId }] = await w.q(`SELECT voucher_id FROM customer_order_charges WHERE id = $1`, [
        chargeId,
      ]);
      expect(voucherId).not.toBeNull();

      const [originalSale] = await w.q(
        `SELECT transaction_date::text AS date FROM customer_balances
          WHERE company_id=$1 AND reference_id=$2 AND reference_type='INVOICE' AND transaction_type='SALE'`,
        [w.companyId, orderId]
      );
      // Reproduce an original finalization timestamp on a different UTC day.
      await w.q("UPDATE customer_orders SET finalized_at = '2026-03-06 00:30:00' WHERE id=$1", [orderId]);
      const reverted = await w.agent.post(`${base(orderId)}/unfinalize`).send({});
      expect(reverted.status, reverted.text).toBe(200);
      expect(await row(w, orderId)).toMatchObject({ status: "LOADING", invoice_number: invoiceNumber });
      expect(await saleRows(w, orderId)).toBe(0);
      expect(await baleStatus(w, baleId)).toBe("RESERVED_FOR_ORDER");
      const [charge] = await w.q(`SELECT voucher_id FROM customer_order_charges WHERE id = $1`, [chargeId]);
      expect(charge.voucher_id).toBeNull();
      const [voucher] = await w.q(`SELECT deleted_at FROM vouchers WHERE id = $1`, [voucherId]);
      expect(voucher.deleted_at).not.toBeNull();
      const sequenceBefore = (
        await w.q("SELECT next_number FROM customer_invoice_sequences WHERE company_id=$1", [w.companyId])
      )[0].next_number;
      expect((await w.agent.post(`${base(orderId)}/finalize-loading`).send({ txDate: "2026-03-05" })).status).toBe(200);
      const refinalized = await w.agent.post(`${base(orderId)}/finalize`).send({ txDate: "2026-03-20" });
      expect(refinalized.status, refinalized.text).toBe(200);
      expect(await row(w, orderId)).toMatchObject({ status: "FINALIZED", invoice_number: invoiceNumber });
      expect(await saleRows(w, orderId)).toBe(1);
      expect(
        (
          await w.q(
            `SELECT transaction_date::text AS date FROM customer_balances
          WHERE company_id=$1 AND reference_id=$2 AND reference_type='INVOICE' AND transaction_type='SALE'`,
            [w.companyId, orderId]
          )
        )[0]
      ).toEqual(originalSale);
      expect(
        (
          await w.q(
            "SELECT v.voucher_date::text AS date FROM vouchers v JOIN customer_order_charges c ON c.voucher_id=v.id WHERE c.id=$1",
            [chargeId]
          )
        )[0]
      ).toEqual(originalSale);
      expect(
        (
          await w.q(
            "SELECT tx_date::text AS date FROM factory_daybook_entries WHERE company_id=$1 AND reference_id=$2 AND tx_type='INVOICE'",
            [w.companyId, orderId]
          )
        )[0]
      ).toEqual(originalSale);
      expect(
        (await w.q("SELECT next_number FROM customer_invoice_sequences WHERE company_id=$1", [w.companyId]))[0]
          .next_number
      ).toBe(sequenceBefore);
    }));

  it("returns a direct invoice to Draft, and legacy rows to the workflow their timestamps show", () =>
    withFactoryWorld(async (w) => {
      const draft = await order(w, "DRAFT");
      expect((await w.agent.post(`${base(draft.orderId)}/finalize`).send({})).status).toBe(200);
      expect((await row(w, draft.orderId)).previous_status).toBe("DRAFT");
      expect((await w.agent.post(`${base(draft.orderId)}/unfinalize`).send({})).status).toBe(200);
      expect((await row(w, draft.orderId)).status).toBe("DRAFT");

      const legacyLoading = await order(w, "FINALIZED", { loadingStarted: true });
      const legacyDraft = await order(w, "FINALIZED");
      for (const legacy of [legacyLoading, legacyDraft]) {
        const res = await w.agent.post(`${base(legacy.orderId)}/unfinalize`).send({});
        expect(res.status, res.text).toBe(200);
      }
      expect((await row(w, legacyLoading.orderId)).status).toBe("LOADING");
      expect((await row(w, legacyDraft.orderId)).status).toBe("DRAFT");
    }));

  it("refuses to revert a paid invoice or an order that is not finalized", () =>
    withFactoryWorld(async (w) => {
      const paid = await order(w, "DRAFT");
      await w.agent.post(`${base(paid.orderId)}/finalize`).send({});
      await w.q(
        `INSERT INTO customer_balances (company_id, customer_id, transaction_date, transaction_type, reference_type,
           reference_id, debit_amount, credit_amount, balance)
         VALUES ($1, $2, '2026-03-06', 'PAYMENT', 'INVOICE', $3, 0, 10, 0)`,
        [w.companyId, paid.customerId, paid.orderId]
      );
      const refused = await w.agent.post(`${base(paid.orderId)}/unfinalize`).send({});
      expect(refused.status).toBe(400);
      expect(refused.body.message).toMatch(/payments recorded/);
      expect((await row(w, paid.orderId)).status).toBe("FINALIZED");
      expect(await saleRows(w, paid.orderId)).toBe(1);
      expect(await baleStatus(w, paid.baleId)).toBe("SOLD");

      const open = await order(w, "LOADING");
      const notFinal = await w.agent.post(`${base(open.orderId)}/unfinalize`).send({});
      expect(notFinal.status).toBe(400);
      expect(notFinal.body.message).toMatch(/Only FINALIZED orders/);
    }));
});
