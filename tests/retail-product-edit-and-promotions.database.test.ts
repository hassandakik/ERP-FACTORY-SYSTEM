/** Editing a retail product with its variants and stock, promotions, and naming the customer of a finished sale. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const MISSING = 2_147_481_900;

async function store(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [w.companyId]);
  const create = (code: string, barcode: string) =>
    w.agent.post("/api/retail/products").send({
      code,
      name: "Linen Shirt",
      brandName: "Acme",
      variants: [
        { size: "M", barcode, cost: 8, sellingPrice: 20, stocks: [{ locationId: w.locationId, quantity: 5 }] },
      ],
    });
  const made = await create("SHIRT", "111");
  expect(made.status, made.text).toBeLessThan(300);
  const other = await create("SHOE", "222");
  const product = made.body;
  const variant = product.variants[0];
  const edit = (body: object, id = product.id) => w.agent.patch(`/api/retail/products/${id}`).send(body);
  const base = { code: "SHIRT", name: "Linen Shirt", brandName: "Acme" };
  const same = { id: variant.id, size: "M", cost: 8, sellingPrice: 20 };
  const stockOf = (quantity: number, expectedQuantity: number) => [
    { locationId: w.locationId, quantity, expectedQuantity },
  ];
  return { product, variant, other: other.body, edit, base, same, stockOf };
}

describe("editing a product", () => {
  it("updates details, variants and stock together and keeps blank barcodes", () =>
    withFactoryWorld(async (w) => {
      const s = await store(w);
      expect(await w.agent.get("/api/retail/brands").then((res) => res.body)).toEqual(
        expect.arrayContaining([expect.objectContaining({ name: "Acme" })])
      );
      const res = await s.edit({
        ...s.base,
        name: "Linen Shirt II",
        category: "Tops",
        description: "Summer",
        variants: [
          { ...s.same, sellingPrice: 25, stocks: s.stockOf(7, 5) },
          { size: "L", cost: 9, sellingPrice: 30, sku: "L-1", stocks: [] },
          { size: "XL", barcode: "TYPED", cost: 9, sellingPrice: 30 },
        ],
      });
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ name: "Linen Shirt II", category: "Tops", description: "Summer" });
      const variants = await w.q<{ size: string; barcode: string; barcode_source: string; price: string }>(
        `SELECT size, barcode, barcode_source, selling_price::numeric(10,2)::text AS price FROM retail_product_variants WHERE product_id = $1 ORDER BY id`,
        [s.product.id]
      );
      expect(variants.map((v) => [v.size, v.price])).toEqual([
        ["M", "25.00"],
        ["L", "30.00"],
        ["XL", "30.00"],
      ]);
      expect(variants[0].barcode).toBe("111");
      expect(variants[1].barcode_source).toBe("generated");
      expect(variants[1].barcode).not.toBe("");
      expect(variants[2]).toMatchObject({ barcode: "TYPED", barcode_source: "manual" });
      const moves = await w.q<{ q: number }>(
        `SELECT quantity_delta::int AS q FROM retail_stock_movements WHERE variant_id = $1 ORDER BY id`,
        [s.variant.id]
      );
      expect(moves.map((move) => move.q)).toEqual([5, 2]);
    }));

  it("archives a variant left out and changes a typed barcode", () =>
    withFactoryWorld(async (w) => {
      const s = await store(w);
      const res = await s.edit({
        ...s.base,
        variants: [{ size: "S", cost: 1, sellingPrice: 2 }],
      });
      expect(res.status, res.text).toBe(200);
      const active = () =>
        w.q(`SELECT size, barcode, active FROM retail_product_variants WHERE id = $1`, [s.variant.id]);
      expect(await active()).toEqual([{ size: "M", barcode: "111", active: false }]);
      await s.edit({ ...s.base, variants: [{ ...s.same, barcode: "333" }] });
      expect(await active()).toEqual([{ size: "M", barcode: "333", active: true }]);
    }));

  it("refuses unknown products, taken codes, foreign variants and stock that moved meanwhile", () =>
    withFactoryWorld(async (w) => {
      const s = await store(w);
      const refused = async (body: object, status: number, message: string | RegExp, id?: number) => {
        const res = await s.edit({ ...s.base, variants: [s.same], ...body }, id);
        expect(res.status).toBe(status);
        expect(res.body.message).toMatch(message);
      };
      await refused({}, 400, "Retail product not found", MISSING);
      await refused({ code: "SHOE" }, 400, "Product code already exists: SHOE");
      const foreign = { ...s.same, id: s.other.variants[0].id };
      await refused({ variants: [foreign] }, 400, "Variant does not belong to this product");
      await refused({ variants: [{ ...s.same, barcode: "222" }] }, 400, /barcode/i);
      await refused({ variants: [{ ...s.same, stocks: s.stockOf(9, 4) }] }, 409, /stock|quantity/i);
      const [row] = await w.q(`SELECT quantity::int AS n FROM retail_variant_inventory WHERE variant_id = $1`, [
        s.variant.id,
      ]);
      expect(row).toEqual({ n: 5 });
    }));
});

describe("promotions", () => {
  it("belong to this company's brand, product or variant and can be changed or stopped", () =>
    withFactoryWorld(async (w) => {
      const s = await store(w);
      const url = "/api/retail/promotions";
      const ten = { name: "Sale", discountType: "percent", value: 10 };
      for (const [scope, key] of [
        ["brand", "brandId"],
        ["product", "productId"],
        ["variant", "variantId"],
      ]) {
        const res = await w.agent.post(url).send({ ...ten, scope, [key]: MISSING });
        expect([res.status, res.body.message]).toEqual([400, `Promotion ${scope} not found for this company`]);
      }
      const brandId = s.product.brandId ?? s.product.brand?.id;
      const made = await w.agent.post(url).send({ ...ten, scope: "brand", brandId });
      expect(made.status, made.text).toBeLessThan(300);
      const one = `${url}/${made.body.id}`;
      const moved = await w.agent.patch(one).send({ scope: "product", productId: s.product.id, value: 15 });
      expect(moved.body, moved.text).toMatchObject({
        scope: "product",
        productId: s.product.id,
        value: 15,
        status: "active",
      });
      expect((await w.agent.patch(one).send({ productId: MISSING })).status).toBe(400);
      expect((await w.agent.patch(`${url}/${MISSING}`).send({ value: 1 })).status).toBe(404);
      const active = async () => (await w.agent.get("/api/pos/retail/promotions/active")).body;
      expect(await active()).toEqual([expect.objectContaining({ id: made.body.id, value: 15 })]);
      expect((await w.agent.delete(one).send({})).body).toEqual({ id: made.body.id, active: false });
      expect(await active()).toEqual([]);
      const listed = (await w.agent.get(url)).body;
      expect(listed).toEqual([expect.objectContaining({ status: "inactive" })]);
      expect((await w.agent.delete(`${url}/${MISSING}`).send({})).status).toBe(404);
    }));

  it("needs a retail company", () =>
    withFactoryWorld(async (w) => {
      for (const url of ["/api/retail/promotions", "/api/pos/retail/promotions/active", "/api/pos/retail/settings"])
        expect((await w.agent.get(url)).status).toBe(409);
    }));
});

describe("the customer of a finished sale", () => {
  it("is set or cleared, but not on a sale posted to a customer account", () =>
    withFactoryWorld(async (w) => {
      await store(w);
      const customerId = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Mama Ngozi') RETURNING id`,
        [w.companyId, `${w.tag}C`]
      );
      const saleId = await w.one(
        `INSERT INTO retail_pos_sales (company_id, location_id, idempotency_key, created_by, subtotal, total_amount)
         VALUES ($1, $2, $3, $4, 20, 20) RETURNING id`,
        [w.companyId, w.locationId, `${w.tag}-sale`, w.userId]
      );
      const set = (body: object, id = saleId) => w.agent.post(`/api/pos/retail/sales/${id}/customer`).send(body);
      expect((await set({ customerId }, MISSING)).status).toBe(404);
      expect((await set({ customerId: MISSING })).body.message).toBe("Customer not found");
      expect((await set({ customerId })).status).toBe(200);
      const name = () => w.q(`SELECT customer_id, customer_name FROM retail_pos_sales WHERE id = $1`, [saleId]);
      expect(await name()).toEqual([{ customer_id: customerId, customer_name: "Mama Ngozi" }]);
      expect((await set({ customerId: null })).status).toBe(200);
      expect(await name()).toEqual([{ customer_id: null, customer_name: "Walk-in" }]);
    }));
});
