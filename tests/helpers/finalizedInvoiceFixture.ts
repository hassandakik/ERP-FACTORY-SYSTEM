/**
 * A finalized two-bale container invoice inside a rolled-back factory world,
 * for REF correction tests (POST /api/factory/finalized-sale-returns/apply with
 * `referenceCorrection`). Mirrors tests/factory-finalized-reference-correction-
 * coverage.test.ts: two SOLD ART-A bales at 10.00 + 12.00, one per-bale line,
 * one unpaid SALE balance of 22.00.
 */
import type { FactoryWorld } from "./rolledBackFactoryApp";
import { loadingWithBales } from "./dispatchFlowFixture";

export type FinalizedInvoice = Awaited<ReturnType<typeof finalizedInvoice>>;

export async function finalizedInvoice(w: FactoryWorld) {
  const { orderId, customerId, bales } = await loadingWithBales(w, ["10.00", "12.00"]);
  await w.q("UPDATE factory_bales SET status = 'SOLD' WHERE id = ANY($1::int[])", [bales.map((b) => b.baleId)]);
  await w.q(
    `UPDATE customer_orders SET status='FINALIZED', previous_status='LOADING',
    invoice_number=$2, container_number=$3, finalized_at=NOW(), subtotal_bales=22,
    grand_total=22, total_qty_bales=2 WHERE id=$1`,
    [orderId, `${w.tag}-INV`, w.tag]
  );
  const lineId = await w.one(
    `INSERT INTO customer_order_lines
    (order_id, article_code, bale_name, qty, weight_per_bale, total_weight, price_per_bale, total_price, pricing_mode)
    VALUES ($1,'ART-A','Mixed Rags',2,25,50,11,22,'per_bale') RETURNING id`,
    [orderId]
  );
  await w.q(
    `INSERT INTO customer_balances
    (company_id, customer_id, transaction_date, transaction_type, reference_type, reference_id, debit_amount, credit_amount, balance)
    VALUES ($1,$2,'2026-06-01','SALE','INVOICE',$3,22,0,22)`,
    [w.companyId, customerId, orderId]
  );

  let seq = 0;
  /** A physical bale in stock at the world's location (override any column). */
  async function stockBale(columns: Record<string, unknown> = {}) {
    seq += 1;
    const ref = `${w.tag}-S${seq}`;
    const values: Record<string, unknown> = {
      company_id: w.companyId,
      bale_code: ref,
      reference_number: ref,
      article_code: "ART-A",
      product_name: "Mixed Rags",
      weight_kg: 30,
      cost_per_kg: 0.2,
      total_cost: 6,
      status: "IN_STOCK",
      erp_location_id: w.locationId,
      ...columns,
    };
    const names = Object.keys(values);
    const id = await w.one(
      `INSERT INTO factory_bales (${names.join(",")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
      names.map((name) => values[name])
    );
    return { id, ref: String(values.reference_number) };
  }

  function apply(
    action: "add" | "remove",
    reference: string,
    options: { expectedTotal?: string; expectedQty?: number; unitPrice?: string; body?: Record<string, unknown> } = {}
  ) {
    return w.agent.post("/api/factory/finalized-sale-returns/apply").send({
      orderId,
      expectedTotal: options.expectedTotal ?? "22.00",
      reason: "Correct physical container loading",
      confirmReturn: true,
      referenceCorrection: {
        action,
        reference,
        expectedQty: options.expectedQty ?? 2,
        ...(options.unitPrice ? { unitPrice: options.unitPrice } : {}),
      },
      ...options.body,
    });
  }

  /** Invoice and stock state that every refusal must leave untouched. */
  async function state() {
    const [order] = await w.q(
      "SELECT total_qty_bales, grand_total::text, subtotal_bales::text FROM customer_orders WHERE id=$1",
      [orderId]
    );
    const lines = await w.q(
      "SELECT article_code, qty, total_price::text FROM customer_order_lines WHERE order_id=$1 ORDER BY id",
      [orderId]
    );
    const loaded = await w.q("SELECT bale_id FROM customer_order_bales WHERE order_id=$1 ORDER BY bale_id", [orderId]);
    const stock = await w.q("SELECT id, status FROM factory_bales WHERE company_id=$1 ORDER BY id", [w.companyId]);
    return { order, lines, loaded, stock };
  }

  return { orderId, customerId, bales, lineId, stockBale, apply, state };
}
