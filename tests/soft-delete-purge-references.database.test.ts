/**
 * The 30-day purge keeps a deleted location, container or order that other
 * records still use, without holding back the unused ones next to it. Runs in
 * one transaction that is rolled back.
 */
import type { PoolClient } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "../server/lib/logger";
import { purgeOldSoftDeletes } from "../server/services/scheduler/maintenance";
import { withRolledBackPool } from "./helpers/routedPoolClient";

let seq = 0;

/** Inserts a row and returns its id. Table and column names are test constants. */
async function add(client: PoolClient, table: string, row: Record<string, unknown>): Promise<number> {
  const columns = Object.keys(row);
  const result = await client.query<{ id: number }>(
    `INSERT INTO ${table}(${columns.join(",")}) VALUES(${columns.map((_, i) => `$${i + 1}`).join(",")}) RETURNING id`,
    Object.values(row)
  );
  return Number(result.rows[0].id);
}

async function remaining(client: PoolClient, table: string, ids: number[]): Promise<number[]> {
  const result = await client.query<{ id: number }>(`SELECT id FROM ${table} WHERE id = ANY($1) ORDER BY id`, [ids]);
  return result.rows.map((row) => row.id);
}

async function seed(client: PoolClient) {
  const tag = `PRR${process.pid}${++seq}`;
  const deleted_at = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  const company_id = await add(client, "companies", { code: tag, name: tag });
  const location = (code: string, deleted = true) =>
    add(client, "locations", {
      company_id,
      code: `${tag}-${code}`,
      name: code,
      deleted_at: deleted ? deleted_at : null,
    });
  const customer_id = await add(client, "customers", { company_id, code: `${tag}-C`, legal_name: `${tag}-C` });
  const order = () => add(client, "customer_orders", { company_id, customer_id, order_date: "2026-01-01" });
  const deleteOrders = (ids: number[]) =>
    client.query("UPDATE customer_orders SET deleted_at = $2 WHERE id = ANY($1)", [ids, deleted_at]);
  const audited = async () => {
    const result = await client.query<{ table_name: string; record_id: number }>(
      `SELECT table_name, record_id FROM audit_log
        WHERE username = 'scheduler:soft-delete-purge' AND company_id = $1 ORDER BY id`,
      [company_id]
    );
    return result.rows.map((row) => [row.table_name, row.record_id]);
  };
  return { tag, company_id, deleted_at, location, order, deleteOrders, audited };
}

beforeEach(() => {
  vi.spyOn(logger, "info").mockImplementation(() => logger);
  vi.spyOn(logger, "warn").mockImplementation(() => logger);
  vi.spyOn(logger, "error").mockImplementation(() => logger);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("purgeOldSoftDeletes and records still in use", () => {
  it("removes an unused location with its own prices and keeps one a price group follows", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const unused = await w.location("UNUSED");
      const follower = await w.location("FOLLOWER");
      const master = await w.location("MASTER", false);
      const item = await add(client, "stock_items", {
        company_id: w.company_id,
        code: `${w.tag}-I`,
        name: `${w.tag}-I`,
        uom: "Bale",
      });
      const price = (location_id: number) =>
        add(client, "stock_item_location_prices", { stock_item_id: item, location_id, selling_price: 9 });
      const unusedPrice = await price(unused);
      const followerPrice = await price(follower);
      await add(client, "location_price_groups", {
        company_id: w.company_id,
        follower_location_id: follower,
        master_location_id: master,
      });

      await purgeOldSoftDeletes();

      expect(await remaining(client, "locations", [unused, follower, master])).toEqual([follower, master]);
      expect(await remaining(client, "stock_item_location_prices", [unusedPrice, followerPrice])).toEqual([
        followerPrice,
      ]);
      expect(await w.audited()).toEqual([["locations", unused]]);
      expect(logger.info).toHaveBeenCalledWith(
        "[Purge] Deleted locations rows that other records still use were retained.",
        { retained: expect.any(Number) }
      );
      expect(logger.error).not.toHaveBeenCalled();
    });
  });

  it("keeps a location that only a table without a foreign key names", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const named = await w.location("NAMED");
      await add(client, "customer_order_bales_history", {
        original_id: 1,
        order_id: 1,
        bale_id: 1,
        bale_reference: `${w.tag}-B`,
        location_id: named,
        weight: 40,
        price_used: 0,
      });

      await purgeOldSoftDeletes();

      expect(await remaining(client, "locations", [named])).toEqual([named]);
      expect(logger.error).not.toHaveBeenCalled();
    });
  });

  it("reads a large table without an index once for all due locations", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const due = [await w.location("A"), await w.location("B"), await w.location("C")];
      const query = vi.spyOn(client, "query");

      await purgeOldSoftDeletes();

      const reads = query.mock.calls
        .map(([text]) => String(text))
        .filter((text) => text.includes("sales_cost_repair_rows"));
      expect(reads).toHaveLength(1);
      expect(reads[0].match(/EXISTS/g)).toHaveLength(1);
      expect(await remaining(client, "locations", due)).toEqual([]);
    });
  });

  it("keeps orders with loaded or removed bales and removes one that only has planned lines", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const shop = await w.location("SHOP", false);
      const planned = await w.order();
      const removedBales = await w.order();
      const loaded = await w.order();
      const history = await w.order();
      const line = (order_id: number) =>
        add(client, "customer_order_expected_lines", {
          company_id: w.company_id,
          order_id,
          article_code: "A",
          expected_qty: 3,
        });
      const plannedLine = await line(planned);
      const keptLine = await line(removedBales);
      const bale = await add(client, "factory_bales", {
        company_id: w.company_id,
        bale_code: `${w.tag}-B`,
        reference_number: `${w.tag}-B`,
        weight_kg: 40,
      });
      const removal = await add(client, "customer_order_bale_removals", {
        order_id: removedBales,
        bale_id: bale,
        reference_number: `${w.tag}-B`,
      });
      const baleRow = { bale_id: bale, bale_reference: `${w.tag}-B`, location_id: shop, weight: 40, price_used: 0 };
      const orderBale = await add(client, "customer_order_bales", { ...baleRow, order_id: loaded });
      await add(client, "customer_order_bales_history", { ...baleRow, original_id: 1, order_id: history });
      const orders = [planned, removedBales, loaded, history];
      await w.deleteOrders(orders);

      await purgeOldSoftDeletes();

      expect(await remaining(client, "customer_orders", orders)).toEqual([removedBales, loaded, history]);
      expect(await remaining(client, "customer_order_expected_lines", [plannedLine, keptLine])).toEqual([keptLine]);
      expect(await remaining(client, "customer_order_bale_removals", [removal])).toEqual([removal]);
      expect(await remaining(client, "customer_order_bales", [orderBale])).toEqual([orderBale]);
      expect(await w.audited()).toEqual([
        ["customer_order_expected_lines", plannedLine],
        ["customer_orders", planned],
      ]);
      expect(logger.error).not.toHaveBeenCalled();
    });
  });

  it("keeps a container with any record of its own and removes an empty one", async () => {
    await withRolledBackPool(async (client) => {
      const w = await seed(client);
      const container = (number: string) =>
        add(client, "factory_containers", {
          company_id: w.company_id,
          container_number: `${w.tag}-${number}`,
          deleted_at: w.deleted_at,
        });
      const empty = await container("EMPTY");
      const tracked = await container("TRACKED");
      await add(client, "factory_container_other_charges", {
        company_id: w.company_id,
        container_id: tracked,
        description: "Port",
        amount: 5,
      });

      await purgeOldSoftDeletes();

      expect(await remaining(client, "factory_containers", [empty, tracked])).toEqual([tracked]);
      expect(await w.audited()).toEqual([["factory_containers", empty]]);
      expect(logger.error).not.toHaveBeenCalled();
    });
  });
});
