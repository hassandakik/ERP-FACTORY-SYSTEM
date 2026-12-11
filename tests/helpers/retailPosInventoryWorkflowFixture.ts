/**
 * Shared seed and ledger helpers for the Retail POS + Inventory workflow
 * integration suites (tests/retail-pos-inventory-workflow-*.test.ts).
 *
 * Each suite file runs in its own isolated Vitest worker, so this module's
 * state belongs to exactly one suite. The suite calls setupRetailPosWorkflow
 * in beforeAll and teardownRetailPosWorkflow in afterAll; the exported `let`
 * bindings are live, so the suite reads the seeded ids after setup.
 */
import request from "supertest";
import { expect } from "vitest";

import { db, pool } from "../../server/db";
import * as schema from "../../shared/schema";
import { getCompanyBusinessDate } from "../../server/lib/dateUtils";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "../setup";

let PREFIX = "";
export let ctx: TestContext;
export let agent: ReturnType<typeof request.agent>;
export let shirtId = 0; // $40, cost $16
export let capId = 0; // $30, cost $10
export let customerId = 0;
export let shiftId = 0;
const today = () => getCompanyBusinessDate(undefined);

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

/** A voucher's lines: account code (or customer:/bank: target), debit, credit. */
export async function voucherLines(voucherNumber: string) {
  return (
    await pool.query(
      `SELECT CASE WHEN ve.customer_id IS NOT NULL THEN 'customer'
                   ELSE COALESCE(la.code, 'bank:' || ve.bank_account_id::text) END AS code,
              ve.debit_amount::text AS d, ve.credit_amount::text AS c
         FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
         LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id
        WHERE v.company_id = $1 AND v.voucher_number = $2 AND v.deleted_at IS NULL
        ORDER BY ve.id`,
      [ctx.companyId, voucherNumber]
    )
  ).rows.map((row) => ({ code: row.code, d: Number(row.d).toFixed(2), c: Number(row.c).toFixed(2) }));
}

/** Net debit balance of a system ledger account across all live vouchers. */
export async function ledgerBalance(code: string): Promise<string> {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(ve.debit_amount - ve.credit_amount), 0)::numeric(20,2)::text AS balance
       FROM voucher_entries ve
       JOIN vouchers v ON v.id = ve.voucher_id
       JOIN ledger_accounts la ON la.id = ve.ledger_account_id
      WHERE v.company_id = $1 AND la.code = $2 AND v.deleted_at IS NULL`,
    [ctx.companyId, code]
  );
  return rows[0].balance;
}

/** The customer's posted receivable from voucher entries (debit positive). */
export async function customerLedger(): Promise<string> {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(ve.debit_amount - ve.credit_amount), 0)::numeric(20,2)::text AS balance
       FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
      WHERE v.company_id = $1 AND ve.customer_id = $2 AND v.deleted_at IS NULL`,
    [ctx.companyId, customerId]
  );
  return rows[0].balance;
}

export async function stock(variantId: number, locationId: number) {
  const { rows } = await pool.query(
    `SELECT quantity::numeric::float8 AS q, average_cost::numeric::float8 AS cost
       FROM retail_variant_inventory WHERE company_id = $1 AND variant_id = $2 AND location_id = $3`,
    [ctx.companyId, variantId, locationId]
  );
  return { q: Number(rows[0]?.q ?? 0), cost: Number(rows[0]?.cost ?? 0) };
}

export async function refundsOf(saleId: number) {
  const { rows } = await pool.query(
    `SELECT method, amount::numeric(20,2)::text AS amount FROM retail_pos_payments
      WHERE company_id = $1 AND sale_id = $2 AND payment_type = 'refund' ORDER BY id`,
    [ctx.companyId, saleId]
  );
  return rows as Array<{ method: string; amount: string }>;
}

export const reconciliation = async () => (await agent.get("/api/retail/financial/inventory-reconciliation")).body;

export async function sell(
  key: string,
  items: Array<{ variantId: number; quantity: number }>,
  payments: unknown[],
  withCustomer = true
) {
  return agent.post("/api/pos/retail/sales").send({
    locationId: ctx.locationId,
    shiftId,
    idempotencyKey: key,
    customerId: withCustomer ? customerId : null,
    payments,
    items,
  });
}

/** The session caches its role at company selection, so re-select the company after changing it. */
export async function actAs(role: "Admin" | "Owner") {
  await pool.query(`UPDATE user_company_roles SET role = $3 WHERE user_id = $1 AND company_id = $2`, [
    ctx.userId,
    ctx.companyId,
    role,
  ]);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
}

/** Seed a Retail company with two variants, an applied inventory opening, a customer and an open shift. */
export async function setupRetailPosWorkflow(prefix: string): Promise<void> {
  PREFIX = prefix;
  ctx = await seedTestData(PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [ctx.companyId]);
  await pool.query(`UPDATE user_company_roles SET role = 'Owner' WHERE user_id = $1 AND company_id = $2`, [
    ctx.userId,
    ctx.companyId,
  ]);
  await db.insert(schema.userLocations).values([
    { userId: ctx.userId, companyId: ctx.companyId, locationId: ctx.locationId },
    { userId: ctx.userId, companyId: ctx.companyId, locationId: ctx.location2Id },
  ]);

  const [brand] = await db
    .insert(schema.retailBrands)
    .values({ companyId: ctx.companyId, name: "RPIW", normalizedName: "rpiw" })
    .returning({ id: schema.retailBrands.id });
  const [product] = await db
    .insert(schema.retailProducts)
    .values({
      companyId: ctx.companyId,
      code: "RPIW-STYLE",
      name: "Workflow Style",
      brandId: brand.id,
      imageUrls: ["https://example.com/rpiw-style.jpg"],
    })
    .returning({ id: schema.retailProducts.id });
  const variants = await db
    .insert(schema.retailProductVariants)
    .values([
      {
        companyId: ctx.companyId,
        productId: product.id,
        color: "Red",
        size: "L",
        barcode: "RPIW-SHIRT-RED-L",
        sku: "RPIW-SHIRT-RL",
        imageUrls: ["https://example.com/rpiw-red-l.jpg"],
        cost: "16.000000",
        sellingPrice: "40.000000",
      },
      {
        companyId: ctx.companyId,
        productId: product.id,
        color: "Blue",
        size: "S",
        barcode: "RPIW-CAP-BLUE-S",
        sku: "RPIW-CAP-BS",
        imageUrls: ["https://example.com/rpiw-blue-s.jpg"],
        cost: "10.000000",
        sellingPrice: "30.000000",
      },
    ])
    .returning({ id: schema.retailProductVariants.id });
  [shirtId, capId] = variants.map((variant) => variant.id);
  await db.insert(schema.retailVariantInventory).values([
    { companyId: ctx.companyId, variantId: shirtId, locationId: ctx.locationId, quantity: "20", averageCost: "16" },
    { companyId: ctx.companyId, variantId: capId, locationId: ctx.locationId, quantity: "20", averageCost: "10" },
    { companyId: ctx.companyId, variantId: shirtId, locationId: ctx.location2Id, quantity: "2", averageCost: "19" },
  ]);

  agent = request.agent(ctx.app);
  expect(
    (await agent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" })).status
  ).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);

  const plan = await agent.get(`/api/retail/financial/inventory-opening/preview?openingDate=${today()}`);
  expect(plan.status).toBe(200);
  const applied = await agent
    .post("/api/retail/financial/inventory-opening/apply")
    .send({ openingDate: today(), planHash: plan.body.planHash, confirm: true });
  expect(applied.status).toBe(200);

  const customer = await agent.post("/api/pos/retail/customers").send({ legalName: `${PREFIX} Customer` });
  expect(customer.status).toBe(201);
  customerId = Number(customer.body.id);

  const shift = await agent.post("/api/pos/shifts/open").send({ locationId: ctx.locationId, openingCash: 0 });
  expect(shift.status).toBe(200);
  shiftId = Number(shift.body.id);
}

export async function teardownRetailPosWorkflow(): Promise<void> {
  await purgeRetailRows();
  await cleanupTestData(PREFIX);
  await closeTestServer();
}
