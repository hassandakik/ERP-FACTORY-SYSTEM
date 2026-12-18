// Run with node --import tsx --test scripts/db/test-retail-orders.ts on an empty,
// fully migrated local disposable database named retail_order_test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { reserveOnlineOrder, decideOnlineOrder, expireOnlineOrders } from "../../server/services/retail/onlineOrders";

test("online reservations against the migrated PostgreSQL schema", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/retail_order_test");
  const db = new Pool({ connectionString: url.href });
  t.after(() => db.end());
  await db.query(`
    INSERT INTO companies(id,name,code,company_type) VALUES (801,'Test A','TA','retail'),(802,'Test B','TB','retail');
    INSERT INTO users(id,username,password) VALUES ('staff-test','staff-test','disabled');
    INSERT INTO locations(id,company_id,code,name,active) VALUES
      (1,801,'AAA','A',true),(2,801,'BBB','B',true),(3,801,'CCC','C',false),(4,802,'DDD','D',true);
    INSERT INTO retail_products(id,company_id,code,name) VALUES (1,801,'T1','Top'),(2,802,'T2','Top');
    INSERT INTO retail_product_variants(id,company_id,product_id,barcode,size,selling_price) VALUES
      (1,801,1,'a','L',12.50),(2,801,1,'b','M',10),(3,802,2,'c','M',9);
    INSERT INTO retail_variant_inventory(company_id,variant_id,location_id,quantity)
      VALUES (801,1,1,2),(801,1,2,1),(801,1,3,20),(801,2,1,1),(802,3,4,3);
  `);
  let n = 1000000;
  const form = (quantity = 1, variantId = 1) => ({
    name: "Test",
    phone: "+96170" + n++,
    area: "A",
    fulfillment: "pickup",
    requestId: randomUUID(),
    items: [{ quantity, variantId }],
  });
  const reserve = (data: unknown) => reserveOnlineOrder(db, 801, data);
  const age = (order: string) =>
    db.query(
      `UPDATE retail_online_orders SET created_at=now()-interval '25 hours',
    expires_at=now()-interval '1 hour' WHERE id=$1`,
      [order]
    );
  const held = async () =>
    Number((await db.query("SELECT coalesce(sum(reserved),0) AS qty FROM retail_active_holds")).rows[0].qty);
  await t.test("invalid, cross-company, inactive and short baskets roll back", async () => {
    await assert.rejects(reserve(form(0)));
    await assert.rejects(reserve({ ...form(), fulfillment: "delivery" }));
    await assert.rejects(reserve(form(1, 3)), /Insufficient/);
    await assert.rejects(reserve(form(4)), /Insufficient/);
    await assert.rejects(reserve({ ...form(), items: [...form().items, ...form(2, 2).items] }), /Insufficient/);
    assert.equal((await db.query("SELECT * FROM retail_online_orders")).rowCount, 0);
    assert.equal(await held(), 0);
  });
  await t.test("retry, location split, database price, inventory guard and exact deadline", async () => {
    const input = form(3);
    const [a, b] = await Promise.all([reserve(input), reserve(input)]);
    assert.deepEqual(a, b);
    assert.equal(await held(), 3);
    assert.equal(
      (await db.query("SELECT expires_at-created_at=interval '24 hours' AS ok FROM retail_online_orders")).rows[0].ok,
      true
    );
    assert.deepEqual(
      (await db.query("SELECT location_id,quantity,unit_price FROM retail_online_allocations ORDER BY location_id"))
        .rows,
      [
        { location_id: 1, quantity: 2, unit_price: "12.500000" },
        { location_id: 2, quantity: 1, unit_price: "12.500000" },
      ]
    );
    await assert.rejects(reserve({ ...input, name: "Changed" }), /conflict/);
    await assert.rejects(reserve({ ...form(), phone: input.phone }), /Pending/);
    await assert.rejects(
      db.query("UPDATE retail_variant_inventory SET quantity=0 WHERE variant_id=1 AND location_id=1"),
      /reserved/
    );
    await assert.rejects(
      db.query("DELETE FROM retail_variant_inventory WHERE variant_id=1 AND location_id=2"),
      /reserved/
    );
    const tenant = await db.connect();
    try {
      await tenant.query(`BEGIN;
        CREATE ROLE order_reader;
        GRANT SELECT ON retail_online_orders,retail_online_allocations,retail_online_fulfillments,retail_active_holds TO order_reader;
        SET LOCAL ROLE order_reader;
        SET LOCAL app.current_company_id='802'`);
      for (const table of ["retail_online_orders", "retail_online_allocations", "retail_active_holds"]) {
        assert.equal((await tenant.query("SELECT * FROM " + table)).rowCount, 0);
      }
      await tenant.query("SET LOCAL app.current_company_id='801'");
      assert.equal((await tenant.query("SELECT * FROM retail_active_holds")).rowCount, 2);
    } finally {
      await tenant.query("ROLLBACK");
      tenant.release();
    }
    await age(a.id);
    assert.equal(await held(), 0);
    await assert.rejects(decideOnlineOrder(db, 801, a.id, "staff-test", "approved"), /expired/);
    assert.equal((await reserve(input)).status, "expired");
    assert.equal(await expireOnlineOrders(db), 1);
    assert.equal(await expireOnlineOrders(db), 0);
  });
  await t.test("concurrent customers compete for the last unit, approval survives expiry", async () => {
    const results = await Promise.allSettled([reserve(form(1, 2)), reserve(form(1, 2))]);
    const winners = results.filter((r) => r.status === "fulfilled");
    assert.equal(winners.length, 1);
    assert.equal(await held(), 1);
    const order = winners[0].value.id;
    await assert.rejects(decideOnlineOrder(db, 802, order, "staff-test", "approved"), /unavailable/);
    await decideOnlineOrder(db, 801, order, "staff-test", "approved");
    await age(order);
    assert.equal(await expireOnlineOrders(db), 0);
    assert.equal(await held(), 1);
    await decideOnlineOrder(db, 801, order, "staff-test", "cancelled");
    assert.equal(await held(), 0);
    const next = await reserve(form(1, 2));
    await decideOnlineOrder(db, 801, next.id, "staff-test", "rejected");
    assert.equal(await held(), 0);
    assert.equal(Number((await db.query("SELECT sum(quantity) AS qty FROM retail_variant_inventory")).rows[0].qty), 27);
  });
});
