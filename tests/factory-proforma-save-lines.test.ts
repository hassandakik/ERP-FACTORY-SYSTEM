/**
 * Saving a proforma with its changed lines in one request
 * (PUT /api/factory/customer-proformas/:id with `lines`): added, changed and
 * removed lines, the reservations and the plan of an open loading all follow,
 * bales already scanned take a changed price per kg, and a refused line leaves
 * the header and every other line as they were. One rolled-back transaction per test.
 */
import { describe, expect, it } from "vitest";

import { type FactoryWorld, withFactoryWorld } from "./helpers/rolledBackFactoryApp";

interface StoredLine {
  id: number;
  article_code: string;
  quantity: number;
  price_per_bale: string;
  pricing_mode: string;
  price_per_kg: string | null;
}

const NO_CHANGES = { create: [], update: [], remove: [] };

async function seedProforma(w: FactoryWorld) {
  const customerId = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Buyer') RETURNING id`,
    [w.companyId, `${w.tag}C`]
  );
  const proformaId = await w.one(
    `INSERT INTO customer_proformas (company_id, customer_id, name, destination, is_active)
     VALUES ($1, $2, 'Before', 'MALI', true) RETURNING id`,
    [w.companyId, customerId]
  );
  const line = (code: string, quantity: number, kg: string | null = null) =>
    w.one(
      `INSERT INTO customer_proforma_lines
         (proforma_id, article_code, product_name, quantity, price_per_bale, pricing_mode, price_per_kg)
       VALUES ($1, $2::varchar, $2::text, $3, $4, $5, $6) RETURNING id`,
      [proformaId, code, quantity, kg ? "0" : "10", kg ? "per_kg" : "per_bale", kg]
    );
  const ids = { keep: await line("KEEP", 4), kilo: await line("KILO", 2, "1.10"), drop: await line("DROP", 3) };

  const lines = () =>
    w.q(
      `SELECT id, article_code, quantity::int, price_per_bale::text, pricing_mode, price_per_kg::float8::text AS price_per_kg
           FROM customer_proforma_lines WHERE proforma_id = $1 ORDER BY article_code`,
      [proformaId]
    ) as Promise<unknown[]> as Promise<StoredLine[]>;
  const save = (body: Record<string, unknown>) =>
    w.agent.put(`/api/factory/customer-proformas/${proformaId}`).send(body);
  return { customerId, proformaId, ids, lines, save };
}

/** An ordinary open loading of the proforma, planned for KEEP and KILO, with one 40 kg KILO bale scanned. */
async function seedOpenLoading(w: FactoryWorld, proformaId: number, customerId: number) {
  const orderId = await w.one(
    `INSERT INTO customer_orders (company_id, customer_id, order_date, status, proforma_id_used)
     VALUES ($1, $2, '2026-01-01', 'LOADING', $3) RETURNING id`,
    [w.companyId, customerId, proformaId]
  );
  for (const [code, quantity] of [
    ["KEEP", 4],
    ["KILO", 2],
  ])
    await w.q(
      `INSERT INTO customer_order_expected_lines
         (company_id, order_id, proforma_id, article_code, product_name, expected_qty)
       VALUES ($1, $2, $3, $4::varchar, $4::text, $5)`,
      [w.companyId, orderId, proformaId, code, quantity]
    );
  await w.q(
    `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, reference_table, reference_id)
     VALUES ($1, '2026-01-01', 'LOADING_CREATED', 'Loading started for customer: Buyer', 'customer_orders', $2)`,
    [w.companyId, orderId]
  );
  const reference = `${w.tag}B1`;
  const baleId = await w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, status, article_code)
     VALUES ($1, $2, $2, 40, 'IN_STOCK', 'KILO') RETURNING id`,
    [w.companyId, reference]
  );
  await w.q(
    `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, price_used, article_code, bale_name)
     VALUES ($1, $2, $3, $4, 40, 44, 'KILO', 'KILO')`,
    [orderId, baleId, reference, w.locationId]
  );
  return orderId;
}

describe("saving a proforma with its changed lines", () => {
  it("saves the header, the added, changed and removed lines, and everything that follows them", async () => {
    await withFactoryWorld(async (w) => {
      const { proformaId, customerId, ids, lines, save } = await seedProforma(w);
      const orderId = await seedOpenLoading(w, proformaId, customerId);

      const res = await save({
        name: "After",
        destination: "MALI",
        isActive: true,
        lines: {
          create: [{ articleCode: "NEW", productName: "New article", quantity: 5, pricePerBale: "7.50" }],
          update: [
            { id: ids.keep, quantity: 6, pricePerBale: "12", pricingMode: "per_bale", pricePerKg: null },
            { id: ids.kilo, quantity: 2, pricePerBale: "0", pricingMode: "per_kg", pricePerKg: "1.25" },
          ],
          remove: [ids.drop],
        },
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body).toMatchObject({ id: proformaId, name: "After" });

      expect((await lines()).map(({ id: _id, ...line }) => line)).toEqual([
        { article_code: "KEEP", quantity: 6, price_per_bale: "12.00", pricing_mode: "per_bale", price_per_kg: null },
        { article_code: "KILO", quantity: 2, price_per_bale: "0.00", pricing_mode: "per_kg", price_per_kg: "1.25" },
        { article_code: "NEW", quantity: 5, price_per_bale: "7.50", pricing_mode: "per_bale", price_per_kg: null },
      ]);
      expect(
        await w.q(
          `SELECT article_code, reserved_qty::int AS qty FROM proforma_stock_reservations
            WHERE proforma_id = $1 ORDER BY article_code`,
          [proformaId]
        )
      ).toEqual([
        { article_code: "KEEP", qty: 6 },
        { article_code: "KILO", qty: 1 },
        { article_code: "NEW", qty: 5 },
      ]);
      expect(
        await w.q(
          `SELECT article_code, expected_qty::int AS qty FROM customer_order_expected_lines
            WHERE order_id = $1 ORDER BY article_code`,
          [orderId]
        )
      ).toEqual([
        { article_code: "KEEP", qty: 6 },
        { article_code: "KILO", qty: 2 },
        { article_code: "NEW", qty: 5 },
      ]);
      // 40 kg at the new 1.25 per kg.
      expect(
        await w.q(`SELECT price_used::text AS price FROM customer_order_bales WHERE order_id = $1`, [orderId])
      ).toEqual([{ price: "50.00" }]);
    });
  });

  it("saves nothing at all when one line is refused", async () => {
    await withFactoryWorld(async (w) => {
      const { proformaId, ids, lines, save } = await seedProforma(w);
      const other = await seedProforma({ ...w, tag: `${w.tag}2` });
      const before = await lines();
      const keep = { id: ids.keep, quantity: 9, pricePerBale: "12", pricingMode: "per_bale", pricePerKg: null };
      const added = { articleCode: "NEW", productName: "New article", quantity: 5, pricePerBale: "7.50" };

      const refusals: Array<[Record<string, unknown>, number, string | RegExp]> = [
        [{ update: [keep], remove: [other.ids.keep] }, 404, "Proforma line not found"],
        [{ update: [keep], remove: [ids.keep] }, 400, "A proforma line was sent twice"],
        [
          { remove: [ids.drop], create: [added, { ...added, articleCode: " new " }] },
          400,
          "Article code already exists in this proforma",
        ],
        [{ update: [keep], create: [{ ...added, articleCode: "keep" }] }, 400, /already exists in this proforma/],
        [{ update: [keep], create: [{ ...added, pricePerBale: "0" }] }, 400, /No price is available for NEW/],
      ];
      for (const [changes, status, message] of refusals) {
        const res = await save({ name: "After", lines: { ...NO_CHANGES, ...changes } });
        expect(res.status, JSON.stringify(res.body)).toBe(status);
        expect(res.body.message).toMatch(message);
        expect(await lines()).toEqual(before);
        expect(await w.q(`SELECT name FROM customer_proformas WHERE id = $1`, [proformaId])).toEqual([
          { name: "Before" },
        ]);
      }
    });
  });

  it("lets an article be removed and added again in one save", async () => {
    await withFactoryWorld(async (w) => {
      const { ids, lines, save } = await seedProforma(w);
      const res = await save({
        lines: {
          ...NO_CHANGES,
          remove: [ids.drop],
          create: [{ articleCode: "DROP", productName: "Again", quantity: 1, pricePerBale: "3" }],
        },
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const again = (await lines()).find((line) => line.article_code === "DROP");
      expect(again).toMatchObject({ quantity: 1, price_per_bale: "3.00" });
      expect(again?.id).not.toBe(ids.drop);
    });
  });

  it("still saves a header without touching the lines", async () => {
    await withFactoryWorld(async (w) => {
      const { lines, save } = await seedProforma(w);
      const before = await lines();
      const res = await save({ name: "Renamed" });
      expect([res.status, res.body.name]).toEqual([200, "Renamed"]);
      expect(await lines()).toEqual(before);
    });
  });
});
