import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { and, eq, sql } from "drizzle-orm";
import { db, pool } from "../server/db";
import * as schema from "../shared/schema";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { defined } from "@shared/defined";

const TEST_PREFIX = "p13adj";
const VOUCHER_DATE = "2026-09-14";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let sequence = 0;

type InventoryState = { quantity: number; averageRate: number; totalValue: number };

async function setInventory(
  locationId: number,
  stockItemId: number,
  quantity: number,
  averageRate: number,
  totalValue: number
): Promise<void> {
  const [existing] = await db
    .select({ id: schema.inventory.id })
    .from(schema.inventory)
    .where(and(eq(schema.inventory.locationId, locationId), eq(schema.inventory.stockItemId, stockItemId)))
    .limit(1);
  const values = {
    quantity: quantity.toFixed(3),
    averageRate: averageRate.toFixed(2),
    totalValue: totalValue.toFixed(2),
    lastUpdated: new Date(),
  };
  if (existing) {
    await db.update(schema.inventory).set(values).where(eq(schema.inventory.id, existing.id));
  } else {
    await db.insert(schema.inventory).values({
      companyId: ctx.companyId,
      locationId,
      stockItemId,
      ...values,
    });
  }
}

async function inventoryState(locationId: number, stockItemId: number): Promise<InventoryState> {
  const [row] = await db
    .select({
      quantity: schema.inventory.quantity,
      averageRate: schema.inventory.averageRate,
      totalValue: schema.inventory.totalValue,
    })
    .from(schema.inventory)
    .where(and(eq(schema.inventory.locationId, locationId), eq(schema.inventory.stockItemId, stockItemId)))
    .limit(1);
  if (!row) return { quantity: 0, averageRate: 0, totalValue: 0 };
  return {
    quantity: Number(row.quantity),
    averageRate: Number(row.averageRate),
    totalValue: Number(row.totalValue),
  };
}

function expectInventory(
  actual: InventoryState,
  expected: { quantity: number; totalValue: number; averageRate?: number }
): void {
  expect(actual.quantity).toBeCloseTo(expected.quantity, 3);
  expect(actual.totalValue).toBeCloseTo(expected.totalValue, 2);
  if (expected.averageRate !== undefined) expect(actual.averageRate).toBeCloseTo(expected.averageRate, 2);
}

async function createVoucher(voucherType: "Production" | "Consumption" | "Mixed"): Promise<number> {
  sequence += 1;
  const [voucher] = await db
    .insert(schema.vouchers)
    .values({
      companyId: ctx.companyId,
      voucherType,
      voucherNumber: `${TEST_PREFIX.toUpperCase()}-${voucherType}-${sequence}`,
      voucherDate: VOUCHER_DATE,
      description: `Phase 13 ${voucherType}`,
      totalAmount: "0",
      currency: "USD",
      optional: false,
      locationId: ctx.locationId,
    })
    .returning();
  return voucher.id;
}

function adjustmentBody(
  voucherId: number,
  adjustmentType: "Production" | "Consumption" | "Mixed",
  stockItemId: number,
  quantity: number,
  rate: number
) {
  return {
    voucherId,
    locationId: ctx.locationId,
    adjustmentType,
    notes: `Phase 13 ${adjustmentType}`,
    items: [{ stockItemId, quantity, rate }],
  };
}

async function adjustmentCount(voucherId: number): Promise<number> {
  const result = await pool.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM stock_adjustment_vouchers WHERE voucher_id = $1",
    [voucherId]
  );
  return Number(result.rows[0]?.count ?? 0);
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  agent = request.agent(ctx.app);
  const login = await agent.post("/api/auth/login").send({
    username: `${TEST_PREFIX}_testuser`,
    password: "testpassword123",
  });
  expect(login.status).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
}, 120000);

afterAll(async () => {
  await pool.query("DELETE FROM inventory_negative_layers WHERE company_id = $1", [ctx.companyId]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("Phase 13 — stock adjustment quantity/value lifecycle", () => {
  it("keeps a Production adjustment exact through create, edit, repeated edit, cancel and retry", async () => {
    const stockItemId = ctx.stockItemIds[0];
    await setInventory(ctx.locationId, stockItemId, 100, 10, 1000);
    const voucherId = await createVoucher("Production");

    const created = await agent
      .post("/api/stock-adjustments")
      .send(adjustmentBody(voucherId, "Production", stockItemId, 10, 20));
    expect(created.status).toBe(201);
    expect(await adjustmentCount(voucherId)).toBe(1);
    expectInventory(await inventoryState(ctx.locationId, stockItemId), {
      quantity: 110,
      totalValue: 1200,
      averageRate: 1200 / 110,
    });

    const editBody = {
      voucherDate: "2026-09-15",
      description: "Phase 13 edited production",
      locationId: ctx.locationId,
      adjustmentType: "Production" as const,
      items: [{ stockItemId, quantity: 5, rate: 30 }],
    };
    const edited = await agent.patch(`/api/vouchers/${voucherId}/adjustment`).send(editBody);
    expect(edited.status).toBe(200);
    expect(Number(edited.body.totalAmount)).toBeCloseTo(150, 2);
    expectInventory(await inventoryState(ctx.locationId, stockItemId), {
      quantity: 105,
      totalValue: 1150,
      averageRate: 1150 / 105,
    });

    const repeated = await agent.patch(`/api/vouchers/${voucherId}/adjustment`).send(editBody);
    expect(repeated.status).toBe(200);
    expectInventory(await inventoryState(ctx.locationId, stockItemId), {
      quantity: 105,
      totalValue: 1150,
      averageRate: 1150 / 105,
    });

    const cancelled = await agent.delete(`/api/vouchers/${voucherId}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.replayed).toBe(false);
    expect(cancelled.body.reversedInventory).toBe(true);
    expectInventory(await inventoryState(ctx.locationId, stockItemId), {
      quantity: 100,
      totalValue: 1000,
      averageRate: 10,
    });

    const retry = await agent.delete(`/api/vouchers/${voucherId}`);
    expect(retry.status).toBe(200);
    expect(retry.body.replayed).toBe(true);
    expect(retry.body.reversedInventory).toBe(false);
    expectInventory(await inventoryState(ctx.locationId, stockItemId), {
      quantity: 100,
      totalValue: 1000,
      averageRate: 10,
    });
  }, 120000);

  it("uses the live inventory value for Consumption and restores that exact value on cancel", async () => {
    const stockItemId = ctx.stockItemIds[1];
    await setInventory(ctx.locationId, stockItemId, 100, 10, 1000);
    const voucherId = await createVoucher("Consumption");

    // Client rate is intentionally different. Consumption must use the locked
    // inventory cost (10), not the browser-supplied 99.
    const created = await agent
      .post("/api/stock-adjustments")
      .send(adjustmentBody(voucherId, "Consumption", stockItemId, -10, 99));
    expect(created.status).toBe(201);
    expect(Number(created.body.items[0].rate)).toBeCloseTo(10, 2);
    expect(Number(created.body.items[0].totalAmount)).toBeCloseTo(100, 2);
    expectInventory(await inventoryState(ctx.locationId, stockItemId), {
      quantity: 90,
      totalValue: 900,
      averageRate: 10,
    });

    const cancelled = await agent.delete(`/api/vouchers/${voucherId}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.replayed).toBe(false);
    expectInventory(await inventoryState(ctx.locationId, stockItemId), {
      quantity: 100,
      totalValue: 1000,
      averageRate: 10,
    });
  }, 120000);

  it("applies one Production adjustment when duplicate submissions race and preserves value on sequential retry", async () => {
    const stockItemId = ctx.stockItemIds[0];
    await setInventory(ctx.locationId, stockItemId, 100, 10, 1000);
    const voucherId = await createVoucher("Production");
    const body = adjustmentBody(voucherId, "Production", stockItemId, 5, 20);

    const [first, second] = await Promise.all([
      agent.post("/api/stock-adjustments").send(body),
      agent.post("/api/stock-adjustments").send(body),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    expect(await adjustmentCount(voucherId)).toBe(1);
    expectInventory(await inventoryState(ctx.locationId, stockItemId), {
      quantity: 105,
      totalValue: 1100,
      averageRate: 1100 / 105,
    });

    const sequentialRetry = await agent.post("/api/stock-adjustments").send(body);
    expect(sequentialRetry.status).toBe(409);
    expect(await adjustmentCount(voucherId)).toBe(1);
    expectInventory(await inventoryState(ctx.locationId, stockItemId), {
      quantity: 105,
      totalValue: 1100,
      averageRate: 1100 / 105,
    });
  }, 120000);
  it("reactivates a soft-deleted STOCK_ADJUSTMENT account instead of inserting a duplicate", async () => {
    const [existingAccount] = await db
      .select()
      .from(schema.ledgerAccounts)
      .where(
        and(eq(schema.ledgerAccounts.companyId, ctx.companyId), eq(schema.ledgerAccounts.code, "STOCK_ADJUSTMENT"))
      )
      .limit(1);
    expect(existingAccount).toBeDefined();

    // Recreates the legacy state (a deleted account that still carries
    // postings); the ledger integrity guard refuses it outside a reviewed repair.
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.ledger_integrity_bypass', 'on', true)`);
      await tx
        .update(schema.ledgerAccounts)
        .set({ active: false, deletedAt: new Date("2026-09-20T00:00:00Z") })
        .where(eq(schema.ledgerAccounts.id, defined(existingAccount, "existingAccount").id));
    });

    const stockItemId = ctx.stockItemIds[0];
    await setInventory(ctx.locationId, stockItemId, 100, 10, 1000);
    const voucherId = await createVoucher("Production");

    const created = await agent
      .post("/api/stock-adjustments")
      .send(adjustmentBody(voucherId, "Production", stockItemId, 1, 20));
    expect(created.status).toBe(201);

    const matchingAccounts = await db
      .select()
      .from(schema.ledgerAccounts)
      .where(
        and(eq(schema.ledgerAccounts.companyId, ctx.companyId), eq(schema.ledgerAccounts.code, "STOCK_ADJUSTMENT"))
      );
    expect(matchingAccounts).toHaveLength(1);
    expect(matchingAccounts[0].id).toBe(defined(existingAccount, "existingAccount").id);
    expect(matchingAccounts[0].active).toBe(true);
    expect(matchingAccounts[0].deletedAt).toBeNull();
  }, 120000);
  it("bulk-corrects multiple original vouchers atomically and rejects stale or excessive removals", async () => {
    await db.update(schema.companies).set({ companyType: "erp" }).where(eq(schema.companies.id, ctx.companyId));
    const [firstItemId, secondItemId] = ctx.stockItemIds;
    const [location] = await db.select().from(schema.locations).where(eq(schema.locations.id, ctx.locationId));
    const [firstItem] = await db.select().from(schema.stockItems).where(eq(schema.stockItems.id, firstItemId));
    const [secondItem] = await db.select().from(schema.stockItems).where(eq(schema.stockItems.id, secondItemId));
    await setInventory(ctx.locationId, firstItemId, 100, 10, 1000);
    await setInventory(ctx.locationId, secondItemId, 100, 10, 1000);
    const firstVoucher = await createVoucher("Production");
    const secondVoucher = await createVoucher("Production");
    // Include an unrelated line in the first voucher: it must survive.
    const firstCreated = await agent.post("/api/stock-adjustments").send({
      ...adjustmentBody(firstVoucher, "Production", firstItemId, 7, 20),
      items: [
        { stockItemId: firstItemId, quantity: 7, rate: 20 },
        { stockItemId: secondItemId, quantity: 2, rate: 10 },
      ],
    });
    expect(firstCreated.status).toBe(201);
    expect(
      (
        await agent
          .post("/api/stock-adjustments")
          .send(adjustmentBody(secondVoucher, "Production", secondItemId, 9, 20))
      ).status
    ).toBe(201);

    const path = "/api/stock-adjustments/bulk-correction";
    const preview = await agent.post(path + "/preview").send({
      companyId: ctx.companyId,
      rows: [
        { date: VOUCHER_DATE, location: location.name, name: firstItem.name, produced: 7 },
        { date: VOUCHER_DATE, location: location.name, name: secondItem.name, produced: 9 },
      ],
    });
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    const first = preview.body.rows[0].match;
    const second = preview.body.rows[1].match;
    expect(first.voucherId).toBe(firstVoucher);
    expect(second.voucherId).toBe(secondVoucher);
    expectInventory(await inventoryState(ctx.locationId, firstItemId), { quantity: 107, totalValue: 1140 });
    expectInventory(await inventoryState(ctx.locationId, secondItemId), { quantity: 111, totalValue: 1200 });

    const selections = [first, second].map((match, index) => ({
      voucherId: match.voucherId,
      lineId: match.lineId,
      token: match.token,
      remove: index === 0 ? 3 : 9,
    }));
    const body = { companyId: ctx.companyId, confirm: true, reason: "Test historical duplicate receipt", selections };
    const excessive = await agent.post(path + "/apply").send({
      ...body,
      selections: [selections[0], { ...selections[1], remove: 10 }],
    });
    expect(excessive.status).toBe(409);
    expectInventory(await inventoryState(ctx.locationId, firstItemId), { quantity: 107, totalValue: 1140 });
    expectInventory(await inventoryState(ctx.locationId, secondItemId), { quantity: 111, totalValue: 1200 });
    expect(
      (await agent.post(path + "/apply").send({ ...body, selections: [selections[0], selections[0]] })).status
    ).toBe(409);
    expect((await agent.post(path + "/apply").send({ ...body, confirm: false })).status).toBe(400);

    const applied = await agent.post(path + "/apply").send(body);
    expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    expect(applied.body).toMatchObject({ vouchers: 2, lines: 2, removed: 12 });
    expectInventory(await inventoryState(ctx.locationId, firstItemId), { quantity: 104, totalValue: 1080 });
    expectInventory(await inventoryState(ctx.locationId, secondItemId), { quantity: 102, totalValue: 1020 });
    const [header] = await db.select().from(schema.vouchers).where(eq(schema.vouchers.id, firstVoucher));
    expect(header.voucherDate).toBe(VOUCHER_DATE);
    expect(Number(header.totalAmount)).toBe(100);
    const [adjustment] = await db
      .select()
      .from(schema.stockAdjustmentVouchers)
      .where(eq(schema.stockAdjustmentVouchers.voucherId, firstVoucher));
    const lines = await db
      .select()
      .from(schema.stockAdjustmentItems)
      .where(eq(schema.stockAdjustmentItems.adjustmentId, adjustment.id));
    expect(lines.map((line) => [line.stockItemId, Number(line.quantity)]).sort((a, b) => a[0] - b[0])).toEqual(
      [
        [firstItemId, 4],
        [secondItemId, 2],
      ].sort((a, b) => a[0] - b[0])
    );
    const [cancelled] = await db.select().from(schema.vouchers).where(eq(schema.vouchers.id, secondVoucher));
    expect(cancelled.deletedAt).not.toBeNull();
    expect(await adjustmentCount(secondVoucher)).toBe(0);
    const replay = await agent.post(path + "/apply").send(body);
    expect(replay.status).toBe(409);
    expectInventory(await inventoryState(ctx.locationId, firstItemId), { quantity: 104, totalValue: 1080 });
    expectInventory(await inventoryState(ctx.locationId, secondItemId), { quantity: 102, totalValue: 1020 });
  }, 120000);
});
