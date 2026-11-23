/**
 * Company scoping of four write routes that take a row id (or a company id)
 * from the request, over HTTP in one rolled-back factory company per test:
 *
 * - PUT /api/factory/customers/:id (row id, and a body companyId)
 * - PATCH /api/factory/customer-proforma-lines/:lineId/toggle-fixed and
 *   POST /api/factory/customer-proformas/:id/apply-production-prices
 * - PATCH /api/stock-transfers/:id (notes)
 * - POST /api/stock-items/bulk-update-prices (body locationId)
 *
 * Another company's row answers exactly like a missing one (404) and nothing
 * of the other company changes; the same-company path still works.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function otherCompany(w: FactoryWorld) {
  return w.one(
    `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'factory') RETURNING id`,
    [`${w.tag}O`]
  );
}

describe("PUT /api/factory/customers/:id", () => {
  it("answers 404 for another company's customer and leaves it unchanged", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w);
      const foreign = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Foreign Buyer') RETURNING id`,
        [other, `${w.tag}FC`]
      );
      const res = await w.agent.put(`/api/factory/customers/${foreign}`).send({ legalName: "Hijacked" });
      expect(res.status).toBe(404);
      expect(res.body.message).toBe("Customer not found");
      const [row] = await w.q(`SELECT legal_name, company_id FROM customers WHERE id = $1`, [foreign]);
      expect(row).toMatchObject({ legal_name: "Foreign Buyer", company_id: other });
    }));

  it("updates the company's own customer but never moves it to another company", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w);
      const own = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Own Buyer') RETURNING id`,
        [w.companyId, `${w.tag}C`]
      );
      // The company scope stage refuses a body companyId other than the session's.
      const moved = await w.agent.put(`/api/factory/customers/${own}`).send({ legalName: "Moved", companyId: other });
      expect(moved.status).toBe(403);
      const [unchanged] = await w.q(`SELECT legal_name, company_id FROM customers WHERE id = $1`, [own]);
      expect(unchanged).toMatchObject({ legal_name: "Own Buyer", company_id: w.companyId });

      const res = await w.agent
        .put(`/api/factory/customers/${own}`)
        .send({ legalName: "Renamed", companyId: w.companyId });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: own, legalName: "Renamed", companyId: w.companyId });
      const [row] = await w.q(`SELECT legal_name, company_id FROM customers WHERE id = $1`, [own]);
      expect(row).toMatchObject({ legal_name: "Renamed", company_id: w.companyId });
    }));
});

async function seedProformas(w: FactoryWorld) {
  const other = await otherCompany(w);
  const customer = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Buyer') RETURNING id`,
    [w.companyId, `${w.tag}C`]
  );
  const foreignCustomer = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Foreign Buyer') RETURNING id`,
    [other, `${w.tag}FC`]
  );
  await w.q(
    `INSERT INTO factory_bale_products (company_id, code, name, article_code, production_price)
     VALUES ($1, $2, 'Shirts', 'ART-1', '12.50')`,
    [w.companyId, `${w.tag}P`]
  );
  const proforma = await w.one(
    `INSERT INTO customer_proformas (company_id, customer_id, name) VALUES ($1, $2, 'Own') RETURNING id`,
    [w.companyId, customer]
  );
  const foreignProforma = await w.one(
    `INSERT INTO customer_proformas (company_id, customer_id, name) VALUES ($1, $2, 'Foreign') RETURNING id`,
    [other, foreignCustomer]
  );
  const line = (proformaId: number) =>
    w.one(
      `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity, price_per_bale)
       VALUES ($1, 'ART-1', 'Shirts', 5, 30) RETURNING id`,
      [proformaId]
    );
  return { proforma, foreignProforma, ownLine: await line(proforma), foreignLine: await line(foreignProforma) };
}

describe("customer proforma line pricing", () => {
  it("toggle-fixed answers 404 for another company's line and toggles the company's own", () =>
    withFactoryWorld(async (w) => {
      const { ownLine, foreignLine } = await seedProformas(w);
      const refused = await w.agent.patch(`/api/factory/customer-proforma-lines/${foreignLine}/toggle-fixed`).send({});
      expect(refused.status).toBe(404);
      expect(refused.body.message).toBe("Line not found");
      const [foreign] = await w.q(`SELECT price_fixed FROM customer_proforma_lines WHERE id = $1`, [foreignLine]);
      expect(foreign.price_fixed).not.toBe(true);

      const ok = await w.agent.patch(`/api/factory/customer-proforma-lines/${ownLine}/toggle-fixed`).send({});
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ id: ownLine, priceFixed: true });
    }));

  it("apply-production-prices answers 404 for another company's proforma and prices the company's own", () =>
    withFactoryWorld(async (w) => {
      const { proforma, foreignProforma, ownLine, foreignLine } = await seedProformas(w);
      const refused = await w.agent.post(`/api/factory/customer-proformas/${foreignProforma}/apply-production-prices`);
      expect(refused.status).toBe(404);
      expect(refused.body.message).toBe("Proforma not found");
      const [foreign] = await w.q(`SELECT price_per_bale FROM customer_proforma_lines WHERE id = $1`, [foreignLine]);
      expect(Number(foreign.price_per_bale)).toBe(30);

      const ok = await w.agent.post(`/api/factory/customer-proformas/${proforma}/apply-production-prices`);
      expect(ok.status).toBe(200);
      expect(ok.body).toEqual({ updated: 1, skipped: 0, fixed: 0 });
      const [own] = await w.q(`SELECT price_per_bale FROM customer_proforma_lines WHERE id = $1`, [ownLine]);
      expect(Number(own.price_per_bale)).toBe(12.5);
    }));
});

describe("PATCH /api/stock-transfers/:id", () => {
  it("answers 404 for another company's transfer and updates the company's own notes", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w);
      const transfer = async (companyId: number, suffix: string) => {
        const source = await w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'A') RETURNING id`, [
          companyId,
          `${w.tag}${suffix}A`,
        ]);
        const dest = await w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'B') RETURNING id`, [
          companyId,
          `${w.tag}${suffix}B`,
        ]);
        const voucherId = await w.one(
          `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, description)
           VALUES ($1, 'Stock Transfer', $2, '2026-02-01', 0, 'original') RETURNING id`,
          [companyId, `${w.tag}${suffix}V`]
        );
        const id = await w.one(
          `INSERT INTO stock_transfer_vouchers (voucher_id, source_location_id, destination_location_id, notes)
           VALUES ($1, $2, $3, 'original') RETURNING id`,
          [voucherId, source, dest]
        );
        return { id, voucherId };
      };
      const own = await transfer(w.companyId, "S");
      const foreign = await transfer(other, "F");

      const refused = await w.agent.patch(`/api/stock-transfers/${foreign.id}`).send({ notes: "hijacked" });
      expect(refused.status).toBe(404);
      expect(refused.body.message).toBe("Transfer not found");
      const [foreignTransfer] = await w.q(`SELECT notes FROM stock_transfer_vouchers WHERE id = $1`, [foreign.id]);
      const [foreignVoucher] = await w.q(`SELECT description FROM vouchers WHERE id = $1`, [foreign.voucherId]);
      expect(foreignTransfer.notes).toBe("original");
      expect(foreignVoucher.description).toBe("original");

      const ok = await w.agent.patch(`/api/stock-transfers/${own.id}`).send({ notes: "updated" });
      expect(ok.status).toBe(200);
      const [ownTransfer] = await w.q(`SELECT notes FROM stock_transfer_vouchers WHERE id = $1`, [own.id]);
      const [ownVoucher] = await w.q(`SELECT description FROM vouchers WHERE id = $1`, [own.voucherId]);
      expect(ownTransfer.notes).toBe("updated");
      expect(ownVoucher.description).toBe("updated");
    }));
});

describe("POST /api/stock-items/bulk-update-prices", () => {
  it("refuses another company's location with 404, writing nothing, and prices the company's own", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w);
      const foreignLocation = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Far') RETURNING id`,
        [other, `${w.tag}FL`]
      );
      const code = `${w.tag}I`;
      const item = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom, selling_price) VALUES ($1, $2, 'Cream', 'KG', '1') RETURNING id`,
        [w.companyId, code]
      );
      const prices = (rows: Array<{ locationId?: number | string }>) =>
        w.agent
          .post("/api/stock-items/bulk-update-prices")
          .send({ prices: rows.map((row) => ({ barcode: code, sellingPrice: "9.75", ...row })) });

      const refused = await prices([{}, { locationId: w.locationId }, { locationId: foreignLocation }]);
      expect(refused.status).toBe(404);
      expect(refused.body.message).toBe("Location not found");
      expect(await w.q(`SELECT 1 FROM stock_item_location_prices WHERE stock_item_id = $1`, [item])).toHaveLength(0);
      const [unchanged] = await w.q(`SELECT selling_price FROM stock_items WHERE id = $1`, [item]);
      expect(Number(unchanged.selling_price)).toBe(1);

      expect((await prices([{ locationId: "abc" }])).status).toBe(400);

      const ok = await prices([{}, { locationId: String(w.locationId) }]);
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ updated: 2, notFound: 0 });
      const located = await w.q(
        `SELECT location_id, selling_price FROM stock_item_location_prices WHERE stock_item_id = $1`,
        [item]
      );
      expect(located).toHaveLength(1);
      expect(located[0]).toMatchObject({ location_id: w.locationId });
      expect(Number(located[0].selling_price)).toBe(9.75);
      const [global] = await w.q(`SELECT selling_price FROM stock_items WHERE id = $1`, [item]);
      expect(Number(global.selling_price)).toBe(9.75);
    }));
});
