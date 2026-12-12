/**
 * The Data Tools silent adjustment services, called directly (no HTTP): typed input
 * in, typed result out, one transaction. Route-level behaviour (roles, body-id
 * ownership, responses) stays covered by erp-stock-paths and the tenant-scope tests.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { applySilentProduction } from "../server/services/inventory/silentProductionService";
import { applySilentTransfer } from "../server/services/inventory/silentTransferService";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "zsilsvc";
let ctx: TestContext;

async function stock(locationId: number, stockItemId: number) {
  const { rows } = await pool.query(
    `SELECT quantity::numeric::text AS q, total_value::text AS v FROM inventory WHERE location_id = $1 AND stock_item_id = $2`,
    [locationId, stockItemId]
  );
  return rows[0] ? { quantity: Number(rows[0].q), value: rows[0].v } : { quantity: 0, value: "0.00" };
}

async function movementCount(sourceType: string) {
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM canonical_stock_movements WHERE company_id = $1 AND source_type = $2`,
    [ctx.companyId, sourceType]
  );
  return rows[0].n as number;
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
}, 120_000);

afterAll(async () => {
  await cleanupTestData(TEST_PREFIX);
  await closeTestServer();
});

describe("silent adjustment services", () => {
  it("produces at the given rate, skips invalid lines and reports the applied count", async () => {
    const [itemId] = ctx.stockItemIds;
    const before = await stock(ctx.locationId, itemId);
    const movementsBefore = await movementCount("silent_production");

    const result = await applySilentProduction({
      companyId: ctx.companyId,
      locationId: ctx.locationId,
      type: "Production",
      items: [
        { stockItemId: itemId, quantity: "4", rate: "2.5" },
        { stockItemId: itemId, quantity: "0", rate: "1" },
        { stockItemId: null, quantity: "3" },
      ],
      actor: null,
    });

    expect(result).toEqual({ applied: 1 });
    const after = await stock(ctx.locationId, itemId);
    expect(after.quantity - before.quantity).toBe(4);
    expect(Number(after.value) - Number(before.value)).toBeCloseTo(10, 2);
    expect(await movementCount("silent_production")).toBe(movementsBefore + 1);
  }, 60_000);

  it("moves stock between two locations and conserves the company's stock value", async () => {
    const [itemId] = ctx.stockItemIds;
    await applySilentProduction({
      companyId: ctx.companyId,
      locationId: ctx.locationId,
      type: "Production",
      items: [{ stockItemId: itemId, quantity: "10", rate: "3" }],
      actor: null,
    });
    const sourceBefore = await stock(ctx.locationId, itemId);
    const destinationBefore = await stock(ctx.location2Id, itemId);

    const result = await applySilentTransfer({
      companyId: ctx.companyId,
      sourceLocationId: ctx.locationId,
      destinationLocationId: ctx.location2Id,
      items: [
        { stockItemId: itemId, quantity: "2", averageRate: "99" },
        { stockItemId: itemId, quantity: "-1" },
      ],
    });

    expect(result).toEqual({ itemsTransferred: 1 });
    const sourceAfter = await stock(ctx.locationId, itemId);
    const destinationAfter = await stock(ctx.location2Id, itemId);
    expect(sourceBefore.quantity - sourceAfter.quantity).toBe(2);
    expect(destinationAfter.quantity - destinationBefore.quantity).toBe(2);
    const relieved = Number(sourceBefore.value) - Number(sourceAfter.value);
    const received = Number(destinationAfter.value) - Number(destinationBefore.value);
    expect(received).toBeCloseTo(relieved, 2);
  }, 60_000);
});
