/**
 * A bale can be on a loading (customer order) only once: migration 0092 adds a
 * unique index on customer_order_bales (order_id, bale_id) over every row not
 * flagged legacy_duplicate. Rows that already repeated a bale before the index
 * are kept and flagged, the earliest copy staying the live one.
 *
 * Each case runs in one rolled-back transaction (withFactoryWorld).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function orderWithBale(w: FactoryWorld) {
  const customerId = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Unique Bale Customer') RETURNING id`,
    [w.companyId, `${w.tag}U${Math.random().toString(36).slice(2, 7)}`]
  );
  const orderId = await w.one(
    `INSERT INTO customer_orders (company_id, customer_id, order_date, status, grand_total)
     VALUES ($1, $2, '2026-10-01', 'LOADING', 0) RETURNING id`,
    [w.companyId, customerId]
  );
  const ref = `${w.tag}UB${Math.random().toString(36).slice(2, 8)}`;
  const baleId = await w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, status, erp_location_id)
     VALUES ($1, $2, $2, 50, 'IN_STOCK', $3) RETURNING id`,
    [w.companyId, ref, w.locationId]
  );
  return { orderId, baleId, ref };
}

const addBale = (w: FactoryWorld, orderId: number, baleId: number, ref: string, legacyDuplicate = false) =>
  w.one(
    `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, price_used, weight, legacy_duplicate)
     VALUES ($1, $2, $3, $4, 10, 50, $5) RETURNING id`,
    [orderId, baleId, ref, w.locationId, legacyDuplicate]
  );

async function errorCode(work: Promise<unknown>) {
  try {
    await work;
  } catch (err) {
    return (err as { code?: string }).code;
  }
  return null;
}

describe("customer_order_bales (order_id, bale_id) uniqueness", () => {
  it("refuses a second copy of a bale on the same order", async () => {
    await withFactoryWorld(async (w) => {
      const { orderId, baleId, ref } = await orderWithBale(w);
      await addBale(w, orderId, baleId, ref);
      await w.q("SAVEPOINT second_copy");
      expect(await errorCode(addBale(w, orderId, baleId, ref))).toBe("23505");
      await w.q("ROLLBACK TO SAVEPOINT second_copy");
      const rows = await w.q(`SELECT id FROM customer_order_bales WHERE order_id = $1`, [orderId]);
      expect(rows).toHaveLength(1);
    });
  });

  it("keeps a flagged legacy copy beside the live row", async () => {
    await withFactoryWorld(async (w) => {
      const { orderId, baleId, ref } = await orderWithBale(w);
      await addBale(w, orderId, baleId, ref);
      await addBale(w, orderId, baleId, ref, true);
      const rows = await w.q<{ legacy_duplicate: boolean }>(
        `SELECT legacy_duplicate FROM customer_order_bales WHERE order_id = $1 ORDER BY id`,
        [orderId]
      );
      expect(rows.map((r) => r.legacy_duplicate)).toEqual([false, true]);
    });
  });

  it("flags every copy after the first when the migration runs over existing duplicates", async () => {
    const migration = readFileSync(
      path.join(process.cwd(), "migrations", "0093_customer_order_bale_unique.sql"),
      "utf8"
    );
    const flagStatement = migration.slice(migration.indexOf("UPDATE"), migration.indexOf("CREATE UNIQUE INDEX"));
    const indexStatement = migration.slice(migration.indexOf("CREATE UNIQUE INDEX"));
    await withFactoryWorld(async (w) => {
      const { orderId, baleId, ref } = await orderWithBale(w);
      // The state before 0092: no index, three copies of one bale. Rolled back with the world.
      await w.q("DROP INDEX customer_order_bales_order_bale_unique");
      const ids = [
        await addBale(w, orderId, baleId, ref),
        await addBale(w, orderId, baleId, ref),
        await addBale(w, orderId, baleId, ref),
      ];
      await w.q(flagStatement);
      await w.q(indexStatement);
      const rows = await w.q<{ id: number; legacy_duplicate: boolean }>(
        `SELECT id, legacy_duplicate FROM customer_order_bales WHERE order_id = $1 ORDER BY id`,
        [orderId]
      );
      expect(rows).toEqual([
        { id: ids[0], legacy_duplicate: false },
        { id: ids[1], legacy_duplicate: true },
        { id: ids[2], legacy_duplicate: true },
      ]);
    });
  });
});
