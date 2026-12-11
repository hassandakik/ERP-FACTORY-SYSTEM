/**
 * POST /api/factory/bale-products/:id/cascade-update (productCascadeRoutes)
 * through the real app inside one rolled-back transaction: body, id and
 * company checks, name and article-code conflicts, grade rules (invalid grade,
 * manual code outside the grade range, generated code past taken ones),
 * price validation, the admin-only label colour, and the cascade of name,
 * weight, article code and grade onto the product's bales. Every refusal
 * leaves the product and its bales unchanged.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { loadingWithBales, postedTrip } from "./helpers/dispatchFlowFixture";

const url = (id: number | string) => `/api/factory/bale-products/${id}/cascade-update`;

async function productWithBale(w: FactoryWorld, articleCode = "HMD11001", name = "Cream mix") {
  const productId = await w.one(
    `INSERT INTO factory_bale_products (company_id, code, article_code, name, weight_per_bale_kg, label_design_color)
     VALUES ($1, $2, $3, $4, 45, '#111111') RETURNING id`,
    [w.companyId, articleCode.replace(/[^A-Z0-9]/gi, "").toUpperCase(), articleCode, name]
  );
  const baleId = await w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, article_code, product_name, product_id,
       weight_kg, status)
     VALUES ($1, $2, $2, $3, $4, $5, 45, 'IN_STOCK') RETURNING id`,
    [w.companyId, `${w.tag}-${articleCode}`, articleCode, name, productId]
  );
  return { productId, baleId };
}

const state = async (w: FactoryWorld, productId: number, baleId: number) => ({
  product: (
    await w.q(
      `SELECT name, article_code, code, selling_price::text AS selling, label_design_color AS color
         FROM factory_bale_products WHERE id = $1`,
      [productId]
    )
  )[0],
  bale: (
    await w.q(`SELECT product_name, article_code, weight_kg::text AS kg, grade FROM factory_bales WHERE id = $1`, [
      baleId,
    ])
  )[0],
});

describe("product cascade update refusals", () => {
  it("refuses bad ids, other companies, conflicts, bad grades and prices", () =>
    withFactoryWorld(async (w) => {
      const { productId, baleId } = await productWithBale(w);
      await productWithBale(w, "HMD12001", "Grade two");
      const before = await state(w, productId, baleId);
      const post = (body: unknown, id: number | string = productId) =>
        w.agent.post(url(id)).set("Content-Type", "application/json").send(JSON.stringify(body));

      expect((await post({}, "abc")).status).toBe(400);
      expect((await post([1, 2])).body.message).toBe("Invalid request data");
      expect((await post({ name: "x" }, 2147483000)).status).toBe(404);
      const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        `${w.tag}O`,
      ]);
      const theirs = await w.one(
        `INSERT INTO factory_bale_products (company_id, code, name) VALUES ($1, $2, 'Theirs') RETURNING id`,
        [other, `${w.tag}T`]
      );
      expect((await post({ name: "Mine" }, theirs)).status).toBe(404);

      expect((await post({ name: null })).body.message).toBe("Product name must be a non-empty string");
      expect((await post({ name: "GRADE TWO" })).body.message).toBe('A product named "GRADE TWO" already exists');
      expect((await post({ grade: "#9" })).body.message).toMatch(/Valid grade is required/);
      expect((await post({ grade: "#1", articleCode: "HMD12077" })).body.message).toBe(
        "Article code for grade #1 must start with HMD11"
      );
      expect((await post({ articleCode: "HMD12001" })).body.message).toBe(
        "A product with this article code already exists"
      );
      expect((await post({ sellingPrice: "abc" })).body.message).toBe(
        "Selling price must be a valid non-negative number"
      );
      expect((await post({ productionPrice: -1 })).body.message).toBe("Cost price must be a valid non-negative number");
      expect((await post({ productionPrice: true })).status).toBe(400);
      const manager = await w.agentFor("Manager");
      const color = await manager.post(url(productId)).send({ labelDesignColor: "#ff0000" });
      expect(color.status).toBe(403);
      expect(await state(w, productId, baleId)).toEqual(before);
    }));
});

describe("product cascade update", () => {
  it("cascades name, weight and a regenerated grade code to the bales", () =>
    withFactoryWorld(async (w) => {
      const { productId, baleId } = await productWithBale(w);
      await productWithBale(w, "HMD13001", "Three a");
      await w.one(
        `INSERT INTO factory_bale_products (company_id, code, article_code, name) VALUES ($1, 'HMD13002', 'X-13', 'Three b') RETURNING id`,
        [w.companyId]
      );
      const res = await w.agent.post(url(productId)).send({
        name: "Renamed",
        weightPerBaleKg: 50,
        grade: "#3",
        sellingPrice: "12.5",
        productionPrice: "",
        labelDesignColor: "#222222",
        description: "d",
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.balesUpdated).toBe(1);
      const after = await state(w, productId, baleId);
      expect(after.product).toMatchObject({
        name: "Renamed",
        article_code: "HMD13003",
        code: "HMD13003",
        color: "#222222",
      });
      expect(Number(after.product.selling)).toBe(12.5);
      expect(after.bale).toMatchObject({ product_name: "Renamed", article_code: "HMD13003", grade: "#3" });
      expect(Number(after.bale.kg)).toBe(50);
    }));

  it("keeps the grade and bales when only prices or an unchanged colour are sent", () =>
    withFactoryWorld(async (w) => {
      const { productId, baleId } = await productWithBale(w);
      const manager = await w.agentFor("Manager");
      const res = await manager
        .post(url(productId))
        .send({ sellingPrice: 3, labelDesignColor: "#111111", weightPerBaleKg: 45, grade: "#1", name: "cream MIX" });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.balesUpdated).toBe(1);
      const after = await state(w, productId, baleId);
      expect(after.bale).toMatchObject({ article_code: "HMD11001", product_name: "cream MIX" });

      const manual = await w.agent
        .post(url(productId))
        .send({ grade: "#1", articleCode: "HMD11050", weightPerBaleKg: null });
      expect(manual.status).toBe(200);
      expect((await state(w, productId, baleId)).bale.article_code).toBe("HMD11050");

      const plain = await w.agent.post(url(productId)).send({ articleCode: "CUSTOM-1" });
      expect(plain.body.product.articleCode).toBe("CUSTOM-1");
    }));
  it("renames existing proformas, expected lines and scanned bales without repricing or crossing companies", () =>
    withFactoryWorld(async (w) => {
      const { productId, baleId } = await productWithBale(w);
      const customer = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, 'C1', 'Buyer') RETURNING id`,
        [w.companyId]
      );
      const proforma = await w.one(
        `INSERT INTO customer_proformas (company_id, customer_id, name) VALUES ($1, $2, 'PF') RETURNING id`,
        [w.companyId, customer]
      );
      const line = await w.one(
        `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity, price_per_bale)
          VALUES ($1, 'HMD11001', 'Stale name', 7, 23) RETURNING id`,
        [proforma]
      );
      const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        w.tag + "O",
      ]);
      const otherCustomer = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, 'C1', 'Other') RETURNING id`,
        [other]
      );
      const otherProforma = await w.one(
        `INSERT INTO customer_proformas (company_id, customer_id, name) VALUES ($1, $2, 'PF') RETURNING id`,
        [other, otherCustomer]
      );
      await w.q(
        `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity, price_per_bale)
          VALUES ($1, 'HMD11001', 'Other name', 3, 15)`,
        [otherProforma]
      );
      const order = await w.one(
        `INSERT INTO customer_orders (company_id, customer_id, order_date, status, proforma_id_used)
          VALUES ($1, $2, '2026-01-01', 'LOADING', $3) RETURNING id`,
        [w.companyId, customer, proforma]
      );
      await w.q(
        `INSERT INTO customer_order_expected_lines (company_id, order_id, proforma_id, article_code, product_name, expected_qty)
          VALUES ($1, $2, $3, 'HMD11001', 'Stale name', 7)`,
        [w.companyId, order, proforma]
      );
      await w.q(
        `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, article_code, bale_name, price_used)
          VALUES ($1, $2, 'TEST-REF', $3, 45, 'HMD11001', 'Stale name', 23)`,
        [order, baleId, w.locationId]
      );
      const verify = async (name: string) => {
        expect(
          (
            await w.q(
              `SELECT product_name, quantity::float8 AS quantity, price_per_bale::text AS price FROM customer_proforma_lines WHERE id=$1`,
              [line]
            )
          )[0]
        ).toMatchObject({ product_name: name, quantity: 7, price: "23.00" });
        expect(
          (
            await w.q(`SELECT product_name, expected_qty FROM customer_order_expected_lines WHERE order_id=$1`, [order])
          )[0]
        ).toMatchObject({ product_name: name, expected_qty: 7 });
        expect(
          (
            await w.q(`SELECT bale_name, price_used::text AS price FROM customer_order_bales WHERE order_id=$1`, [
              order,
            ])
          )[0]
        ).toMatchObject({ bale_name: name, price: "23.00" });
        expect(
          (await w.q(`SELECT product_name FROM customer_proforma_lines WHERE proforma_id=$1`, [otherProforma]))[0]
            .product_name
        ).toBe("Other name");
      };
      const renamed = await w.agent.post(url(productId)).send({ name: "New product name" });
      expect(renamed.status, JSON.stringify(renamed.body)).toBe(200);
      await verify("New product name");
      const patched = await w.agent.patch(`/api/factory/bale-products/${productId}`).send({ name: "Another name" });
      expect(patched.status, JSON.stringify(patched.body)).toBe(200);
      await verify("Another name");
    }));
});

describe("product renames with posted dispatch evidence", () => {
  it("renames the catalogue and free stock without rewriting posted bales or their financial evidence", () =>
    withFactoryWorld(async (w) => {
      const { productId, baleId: stockId } = await productWithBale(w, "ART-A", "Mixed Rags");
      const { orderId, bales } = await loadingWithBales(w, ["10.00"]);
      const postedBaleId = bales[0].baleId;
      await w.q("UPDATE factory_bales SET product_id = $1 WHERE id = $2", [productId, postedBaleId]);
      await postedTrip(w, orderId, [bales[0].reference]);

      const frozen = async () => ({
        physical: (
          await w.q("SELECT product_name, status, weight_kg, total_cost FROM factory_bales WHERE id = $1", [
            postedBaleId,
          ])
        )[0],
        loading: (
          await w.q("SELECT bale_name, price_used FROM customer_order_bales WHERE order_id = $1", [orderId])
        )[0],
        snapshot: (
          await w.q(
            "SELECT product_name, unit_price, line_total FROM factory_dispatch_trip_financial_bales WHERE bale_id = $1",
            [postedBaleId]
          )
        )[0],
      });
      const before = await frozen();
      expect(before.snapshot.product_name).toBe("Mixed Rags");

      const renamed = await w.agent.post(url(productId)).send({ name: "Updated stock name" });
      expect(renamed.status, renamed.text).toBe(200);
      expect(renamed.body.balesUpdated).toBe(1);
      expect((await state(w, productId, stockId)).bale.product_name).toBe("Updated stock name");
      expect(await frozen()).toEqual(before);

      const patched = await w.agent
        .patch(`/api/factory/bale-products/${productId}`)
        .send({ name: "Patched stock name" });
      expect(patched.status, patched.text).toBe(200);
      expect((await state(w, productId, stockId)).bale.product_name).toBe("Patched stock name");
      expect(await frozen()).toEqual(before);
    }));
});
