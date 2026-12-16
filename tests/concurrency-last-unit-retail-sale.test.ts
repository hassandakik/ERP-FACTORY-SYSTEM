/**
 * Two Retail POS tills selling the last unit of a variant at the same time
 * (POST /api/pos/retail/sales) against PostgreSQL.
 *
 * createRetailSaleInTx (server/services/retail/retail-sale/createRetailSaleInTx.ts) locks
 * the variant and its inventory row inside the sale transaction and checks the
 * locked quantity. These tests race real HTTP sales with distinct idempotency
 * keys (two real sales, not a retry) and prove that, with negative selling off:
 *
 *   - exactly one sale of the last unit succeeds, the other is refused for stock;
 *   - the variant ends at exactly zero on hand, never negative;
 *   - only the winner records a sale, a sale line, a stock movement and a
 *     RETAIL-SALE journal, and the stock sub-ledger still equals
 *     RETAIL-INVENTORY;
 *   - with N units on the shelf and more than N single-unit sales racing,
 *     exactly N succeed.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db, pool } from "../server/db";
import * as schema from "../shared/schema";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { getCompanyBusinessDate } from "../server/lib/dateUtils";
import { defined } from "@shared/defined";

const PREFIX = "concretaillast";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let variantId = 0;
let shiftId = 0;
let saleSeq = 0;

async function purgeRetailRows() {
  for (const table of [
    "retail_cash_movements",
    "retail_inventory_openings",
    "retail_pos_payments",
    "retail_pos_return_items",
    "retail_pos_returns",
    "retail_pos_sale_items",
    "retail_pos_sales",
    "retail_stock_movements",
    "retail_stock_operations",
    "retail_variant_inventory",
    "retail_product_variants",
    "retail_products",
    "retail_brands",
    "retail_accounting_settings",
    "pos_shifts",
  ]) {
    await pool.query(`DELETE FROM ${table} WHERE company_id = $1`, [ctx.companyId]);
  }
}

async function onHand(): Promise<number> {
  const { rows } = await pool.query(
    `SELECT quantity::float8 AS q FROM retail_variant_inventory
      WHERE company_id = $1 AND variant_id = $2 AND location_id = $3`,
    [ctx.companyId, variantId, ctx.locationId]
  );
  return Number(rows[0].q);
}

/** Restock through the inventory row and the ledger together, so the sub-ledger stays reconciled. */
async function restockTo(quantity: number): Promise<void> {
  const current = await onHand();
  if (current === quantity) return;
  const adjusted = await agent.post("/api/pos/retail/adjustments").send({
    idempotencyKey: `${PREFIX}-restock-${quantity}-${Date.now()}`,
    variantId,
    locationId: ctx.locationId,
    quantityDelta: quantity - current,
    reason: `${PREFIX} restock`,
  });
  expect(adjusted.status).toBe(201);
  expect(await onHand()).toBe(quantity);
}

async function posted(): Promise<{ sales: number; lines: number; movements: number; journals: number }> {
  const sales = await pool.query(`SELECT COUNT(*)::int AS n FROM retail_pos_sales WHERE company_id = $1`, [
    ctx.companyId,
  ]);
  const lines = await pool.query(
    `SELECT COALESCE(SUM(quantity), 0)::float8 AS n FROM retail_pos_sale_items WHERE company_id = $1 AND variant_id = $2`,
    [ctx.companyId, variantId]
  );
  const movements = await pool.query(
    `SELECT COUNT(*)::int AS n FROM retail_stock_movements
      WHERE company_id = $1 AND variant_id = $2 AND movement_type = 'sale'`,
    [ctx.companyId, variantId]
  );
  const journals = await pool.query(
    `SELECT COUNT(*)::int AS n FROM vouchers
      WHERE company_id = $1 AND voucher_number LIKE 'RETAIL-SALE-%' AND deleted_at IS NULL`,
    [ctx.companyId]
  );
  return {
    sales: sales.rows[0].n,
    lines: Number(lines.rows[0].n),
    movements: movements.rows[0].n,
    journals: journals.rows[0].n,
  };
}

function sell(label: string) {
  saleSeq += 1;
  return agent.post("/api/pos/retail/sales").send({
    locationId: ctx.locationId,
    shiftId,
    idempotencyKey: `${PREFIX}-${label}-${saleSeq}`,
    customerId: null,
    payments: [{ method: "cash", amount: 40, tenderedAmount: 40 }],
    items: [{ variantId, quantity: 1 }],
  });
}

async function expectReconciled(): Promise<void> {
  const reconciliation = await agent.get("/api/retail/financial/inventory-reconciliation");
  expect(reconciliation.status).toBe(200);
  expect(reconciliation.body).toMatchObject({ difference: "0.00" });
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [ctx.companyId]);
  await pool.query(
    `UPDATE user_company_roles SET role = 'Owner', can_sell_negative_stock = false WHERE user_id = $1 AND company_id = $2`,
    [ctx.userId, ctx.companyId]
  );
  await db
    .insert(schema.userLocations)
    .values({ userId: ctx.userId, companyId: ctx.companyId, locationId: ctx.locationId });

  const [brand] = await db
    .insert(schema.retailBrands)
    .values({ companyId: ctx.companyId, name: "CRL", normalizedName: "crl" })
    .returning({ id: schema.retailBrands.id });
  const [product] = await db
    .insert(schema.retailProducts)
    .values({ companyId: ctx.companyId, code: "CRL-STYLE", name: "Last Unit Style", brandId: brand.id })
    .returning({ id: schema.retailProducts.id });
  const [variant] = await db
    .insert(schema.retailProductVariants)
    .values({
      companyId: ctx.companyId,
      productId: product.id,
      color: "Black",
      size: "M",
      barcode: "CRL-BLACK-M",
      sku: "CRL-BM",
      cost: "16.000000",
      sellingPrice: "40.000000",
    })
    .returning({ id: schema.retailProductVariants.id });
  variantId = variant.id;
  await db.insert(schema.retailVariantInventory).values({
    companyId: ctx.companyId,
    variantId,
    locationId: ctx.locationId,
    quantity: "1",
    averageCost: "16",
  });

  agent = request.agent(ctx.app);
  expect(
    (await agent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" })).status
  ).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);

  const today = getCompanyBusinessDate(undefined);
  const plan = await agent.get(`/api/retail/financial/inventory-opening/preview?openingDate=${today}`);
  expect(plan.status).toBe(200);
  const applied = await agent
    .post("/api/retail/financial/inventory-opening/apply")
    .send({ openingDate: today, planHash: plan.body.planHash, confirm: true });
  expect(applied.status).toBe(200);

  const shift = await agent.post("/api/pos/shifts/open").send({ locationId: ctx.locationId, openingCash: 0 });
  expect(shift.status).toBe(200);
  shiftId = Number(shift.body.id);
}, 120_000);

afterAll(async () => {
  await purgeRetailRows();
  await cleanupTestData(PREFIX);
  await closeTestServer();
}, 120_000);

describe("Retail POS: two sales of the last unit", () => {
  it("sells the last unit exactly once when two tills ring it up together", async () => {
    expect(await onHand()).toBe(1);
    const before = await posted();

    const responses = await Promise.all([sell("till-1"), sell("till-2")]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const refused = defined(
      responses.find((response) => response.status !== 201),
      "responses entry with status !== 201"
    );
    expect(refused.body.message).toMatch(/Insufficient stock/);

    expect(await onHand()).toBe(0);
    const after = await posted();
    expect(after.sales - before.sales).toBe(1);
    expect(after.lines - before.lines).toBe(1);
    expect(after.movements - before.movements).toBe(1);
    expect(after.journals - before.journals).toBe(1);
    await expectReconciled();
  }, 60_000);

  it("sells exactly the units on the shelf when more single-unit sales race than there is stock", async () => {
    await restockTo(3);
    const before = await posted();

    const responses = await Promise.all(Array.from({ length: 7 }, (_, i) => sell(`rush-${i}`)));
    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 201)).toHaveLength(3);
    expect(statuses.filter((status) => status === 409)).toHaveLength(4);

    expect(await onHand()).toBe(0);
    const after = await posted();
    expect(after.sales - before.sales).toBe(3);
    expect(after.lines - before.lines).toBe(3);
    expect(after.movements - before.movements).toBe(3);
    expect(after.journals - before.journals).toBe(3);
    await expectReconciled();
  }, 60_000);
});
