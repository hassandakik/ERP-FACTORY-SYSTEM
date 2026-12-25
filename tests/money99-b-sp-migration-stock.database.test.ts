/**
 * Copying a company's stock to its Supplier Partner company: each item keeps
 * its grade and category by name, deleted items are left out with a warning,
 * and a failed copy is recorded as failed.
 */
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { registerSpMigrationStockRoutes } from "../server/routes/sp-migration/spMigrationStockRoutes";
import { failStatements } from "./helpers/money99bStock";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import {
  captureRouteHandlers,
  createSpMigrationPair,
  insertInventory,
  insertLocation,
  insertStockItem,
  pairBody,
  scalar,
  type SpMigrationPair,
} from "./helpers/spMigrationCoverageFixture";

const { call } = captureRouteHandlers(registerSpMigrationStockRoutes);
const run = async (step: "master" | "opening", pair: SpMigrationPair) => {
  const reply = await call(`POST /api/sp/migration/gc-stock-${step}`, {
    body: pairBody(pair, { confirmation: "MIGRATE" }),
  });
  return { status: reply.status, body: Object(reply.body) };
};

const NAMED = {
  stock_grades: "INSERT INTO stock_grades(company_id,name,active) VALUES($1,$2,true) RETURNING id",
  stock_categories: "INSERT INTO stock_categories(company_id,name,active) VALUES($1,$2,true) RETURNING id",
};
const named = async (client: PoolClient, table: keyof typeof NAMED, companyId: number, name: string) =>
  Number((await client.query(NAMED[table], [companyId, name])).rows[0].id);

/** Two source items in stock: one with a grade and category the target already has, one with new ones. */
const copied = (work: (client: PoolClient, pair: SpMigrationPair, shop: number) => Promise<void>) =>
  withRolledBackPool(async (client) => {
    const pair = await createSpMigrationPair("money99bspstock");
    const shop = await insertLocation(pair.sourceId, `${pair.code}-L1`, "Shop");
    await named(client, "stock_grades", pair.targetId, "Grade A");
    await named(client, "stock_categories", pair.targetId, "Shoes");
    for (const [suffix, grade, category] of [
      ["I1", "Grade A", "Shoes"],
      ["I2", "Grade B", "Bags"],
    ]) {
      const item = await insertStockItem(pair.sourceId, `${pair.code}-${suffix}`);
      await client.query("UPDATE stock_items SET grade_id=$2, category_id=$3 WHERE id=$1", [
        item,
        await named(client, "stock_grades", pair.sourceId, grade),
        await named(client, "stock_categories", pair.sourceId, category),
      ]);
      await insertInventory(pair.sourceId, shop, item, "5", "2", "10");
    }
    await work(client, pair, shop);
  });

describe("copying stock to the Supplier Partner company", () => {
  it("keeps each item's grade and category and creates only the missing ones", () =>
    copied(async (client, pair) => {
      const master = await run("master", pair);
      expect(master.status).toBe(200);
      const { rows } = await client.query(
        `SELECT right(i.code,2) AS item, g.name AS grade, c.name AS category FROM stock_items i
           JOIN stock_grades g ON g.id=i.grade_id AND g.company_id=i.company_id
           JOIN stock_categories c ON c.id=i.category_id AND c.company_id=i.company_id
          WHERE i.company_id=$1 ORDER BY i.code`,
        [pair.targetId]
      );
      expect(rows).toEqual([
        { item: "I1", grade: "Grade A", category: "Shoes" },
        { item: "I2", grade: "Grade B", category: "Bags" },
      ]);
      expect(await scalar("SELECT count(*)::int FROM stock_grades WHERE company_id=$1", [pair.targetId])).toBe(2);
      expect(await scalar("SELECT count(*)::int FROM stock_categories WHERE company_id=$1", [pair.targetId])).toBe(2);
    }));

  it("leaves out the stock of a deleted item and says so", () =>
    copied(async (client, pair, shop) => {
      const deleted = await insertStockItem(pair.sourceId, `${pair.code}-GONE`);
      await insertInventory(pair.sourceId, shop, deleted, "7", "1", "7");
      await client.query("UPDATE stock_items SET deleted_at=now() WHERE id=$1", [deleted]);
      expect((await run("master", pair)).status).toBe(200);
      const opening = await run("opening", pair);
      expect(opening.status).toBe(200);
      expect(opening.body.warnings).toHaveLength(1);
      expect(
        await scalar("SELECT sum(qty_in)::float FROM sp_stock_movements WHERE company_id=$1", [pair.targetId])
      ).toBe(10);
    }));

  it("records an opening that failed and names the reason", () =>
    copied(async (client, pair) => {
      expect((await run("master", pair)).status).toBe(200);
      const recover = failStatements({ client }, /SELECT inv.stock_item_id, inv.location_id/, "The disk is full");
      const opening = await run("opening", pair);
      recover();
      expect(opening.status).toBe(500);
      expect(opening.body.message).toContain("Stock opening migration failed");
      const { rows } = await client.query("SELECT status FROM sp_migration_rehearsal_runs WHERE id=$1", [
        opening.body.runId,
      ]);
      expect(rows).toEqual([{ status: "failed" }]);
      expect(await scalar("SELECT count(*)::int FROM sp_stock_movements WHERE company_id=$1", [pair.targetId])).toBe(0);
    }));
});
