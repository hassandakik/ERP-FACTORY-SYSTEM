/**
 * PATCH /api/purchase-orders/:id once stock has been received, over HTTP in a
 * rolled-back world. Inside the locked transaction the posted cost basis is
 * rechecked: a received container (status OFFLOADED, or any non-optional
 * offload) refuses item-quantity, rate and stock-item changes, item-total and
 * charge changes on the charge-only path, and a currency change, writing
 * nothing. The route's fast pre-check only covers an OFFLOADED status; a
 * container still marked OTW with an active offload is refused by the
 * in-transaction recheck. An optional (preview) offload is not a receipt.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function seed(w: FactoryWorld, status: string) {
  const supplier = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Offload Supplier', '') RETURNING id`,
    [w.companyId, `${w.tag}S`]
  );
  const item = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Shirts', 'PCS') RETURNING id`,
    [w.companyId, `${w.tag}I`]
  );
  const other = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Jeans', 'PCS') RETURNING id`,
    [w.companyId, `${w.tag}J`]
  );
  const container = await w.one(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id, status)
     VALUES ($1, $2, '2026-06-01', $3, $4) RETURNING id`,
    [w.companyId, `${w.tag}C`, supplier, status]
  );
  const po = await w.one(
    `INSERT INTO purchase_orders (company_id, container_id, po_number, supplier_id, currency, items_total, freight)
     VALUES ($1, $2, $3, $4, 'USD', '150', '20') RETURNING id`,
    [w.companyId, container, `${w.tag}PO`, supplier]
  );
  const line = await w.one(
    `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total)
     VALUES ($1, $2, 'Shirts', '6', '25', '150') RETURNING id`,
    [po, item]
  );
  return { container, po, line, item, other };
}

const offload = (w: FactoryWorld, containerId: number, optional: boolean) =>
  w.q(
    `INSERT INTO container_offloads (container_id, location_id, total_bales, additional_cost_per_bale, optional)
     VALUES ($1, $2, 6, '0', $3)`,
    [containerId, w.locationId, optional]
  );

const lines = (w: FactoryWorld, po: number) =>
  w.q(
    `SELECT id, stock_item_id, quantity::numeric::text AS quantity, rate::numeric::text AS rate
       FROM po_line_items WHERE po_id = $1 ORDER BY id`,
    [po]
  );

describe("PATCH /api/purchase-orders/:id after the stock was received", () => {
  it("refuses repricing, quantity, item-total, charge and currency changes and writes nothing", () =>
    withFactoryWorld(async (w) => {
      const { po, line, item } = await seed(w, "OFFLOADED");
      const before = await lines(w, po);
      const patch = (body: Record<string, unknown>) => w.agent.patch(`/api/purchase-orders/${po}`).send(body);
      const sameLine = { id: line, stockItemId: item, itemName: "Shirts", quantity: "6", rate: "25" };

      const repriced = await patch({ items: [{ ...sameLine, rate: "26" }] });
      expect(repriced.status, repriced.text).toBe(409);
      const quantity = await patch({ items: [{ ...sameLine, quantity: "5" }] });
      expect(quantity.status, quantity.text).toBe(409);
      const freight = await patch({ freight: "25" });
      expect(freight.status, freight.text).toBe(409);
      const currency = await patch({ items: [sameLine], currency: "EUR" });
      expect([currency.status, currency.body.message]).toEqual([
        409,
        "Cannot change purchase currency after stock has been received.",
      ]);

      expect(await lines(w, po)).toEqual(before);
      const [stored] = await w.q(
        `SELECT freight::numeric::text AS freight, currency FROM purchase_orders WHERE id = $1`,
        [po]
      );
      expect(stored).toEqual({ freight: "20.00", currency: "USD" });
    }));

  it("refuses a stock-item swap inside the transaction when an offload exists but the status still reads OTW", () =>
    withFactoryWorld(async (w) => {
      const { container, po, line, other } = await seed(w, "OTW");
      await offload(w, container, false);
      const before = await lines(w, po);

      const swap = await w.agent
        .patch(`/api/purchase-orders/${po}`)
        .send({ items: [{ id: line, stockItemId: other, itemName: "Shirts", quantity: "6", rate: "25" }] });
      expect(swap.status, swap.text).toBe(409);
      expect(await lines(w, po)).toEqual(before);

      const charge = await w.agent.patch(`/api/purchase-orders/${po}`).send({ freight: "25" });
      expect(charge.status, charge.text).toBe(409);
    }));

  it("treats an optional offload as no receipt, so the purchase can still be edited", () =>
    withFactoryWorld(async (w) => {
      const { container, po } = await seed(w, "OTW");
      await offload(w, container, true);

      const charge = await w.agent.patch(`/api/purchase-orders/${po}`).send({ freight: "25" });
      expect(charge.status, charge.text).toBe(200);
      const [stored] = await w.q(`SELECT freight::numeric::text AS freight FROM purchase_orders WHERE id = $1`, [po]);
      expect(stored.freight).toBe("25.00");
    }));
});
