import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Pool } from "pg";
import { reserveOnlineOrder, decideOnlineOrder } from "../../server/services/retail/onlineOrders";
import { runOrderNotificationTick } from "../../server/services/retail/onlineOrderWhatsAppWorker";
import type { DeliveryResult } from "../../server/services/retail/onlineOrderWhatsAppTransport";

test("durable WhatsApp notifications on migrated PostgreSQL, mocked provider", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/retail_order_test");
  const db = new Pool({ connectionString: url.href });
  t.after(() => db.end());
  await db.query(`INSERT INTO companies(id,name,code,company_type) VALUES (811,'WA A','WAA','retail'),(812,'WA B','WAB','retail');
    INSERT INTO locations(id,company_id,code,name,active) VALUES (811,811,'WA','WA',true),(812,812,'WB','WB',true);
    INSERT INTO retail_products(id,company_id,code,name) VALUES (811,811,'WA','Test shirt'),(812,812,'WB','Other shirt');
    INSERT INTO retail_product_variants(id,company_id,product_id,barcode,size,selling_price) VALUES (811,811,811,'wa','L',12),(812,812,812,'wb','M',10);
    INSERT INTO retail_variant_inventory(company_id,variant_id,location_id,quantity) VALUES (811,811,811,30),(812,812,812,30);`);
  const destination = { instanceId: "1234567890", chatId: "96170000000@c.us" };
  const env = { NODE_ENV: "test", RETAIL_ONLINE_WHATSAPP_ENABLED: "true", RETAIL_ONLINE_ORDER_COMPANIES: "811",
    RETAIL_ONLINE_WHATSAPP_DESTINATIONS: JSON.stringify({ 811: destination }) };
  let n = 0;
  const form = (variantId = 811, quantity = 1) => ({ requestId: randomUUID(), name: "Test customer", phone: "+961710000" + String(++n).padStart(3,"0"), area: "Test", fulfillment: "delivery", address: "Test address", notes: "Note", items: [{ variantId, quantity }] });
  const reserve = () => reserveOnlineOrder(db,811,form());
  let calls = 0;
  let outcome: DeliveryResult = { state: "accepted", code: "provider_accepted", idMessage: "receipt-123" };
  const dependencies = {
    settings: async () => ({ instanceId: destination.instanceId, apiToken: "mock", enabled: true, dailyAutoSend: false, monthlyAutoSend: false, dailyRecipientId: null }),
    send: async (_settings: unknown, dest: typeof destination, message: string) => {
      calls++;
      assert.deepEqual(dest, destination);
      assert.match(message, /Test customer/);
      assert.match(message, /Test shirt/);
      assert.match(message, /Test address/);
      return outcome;
    },
  };
  const tick = () => runOrderNotificationTick(db, env, dependencies);
  const state = async (id: string) => (await db.query("SELECT state,attempts,provider_message_id FROM retail_online_whatsapp_outbox WHERE company_id=811 AND order_id=$1",[id])).rows[0];
  const due = (id: string) => db.query("UPDATE retail_online_whatsapp_outbox SET next_attempt_at=now()-interval '1 second' WHERE order_id=$1",[id]);
  await t.test("rollback, duplicate checkout, company isolation and concurrent workers", async () => {
    await assert.rejects(reserveOnlineOrder(db,811,form(811,31)), /Insufficient/);
    assert.equal((await db.query("SELECT * FROM retail_online_whatsapp_outbox WHERE company_id=811")).rowCount,0);
    const input = form();
    const [a,b] = await Promise.all([reserveOnlineOrder(db,811,input), reserveOnlineOrder(db,811,input)]);
    assert.deepEqual(a,b);
    const other = await reserveOnlineOrder(db,812,form(812));
    assert.equal(await runOrderNotificationTick(db,{...env,NODE_ENV:"production"},dependencies),0);
    assert.equal(await runOrderNotificationTick(db,env,{...dependencies,settings:async()=>null}),0);
    await Promise.all([tick(),tick()]);
    assert.equal(calls,1);
    assert.deepEqual(await state(a.id),{state:"accepted",attempts:1,provider_message_id:"receipt-123"});
    assert.equal((await db.query("SELECT state FROM retail_online_whatsapp_outbox WHERE order_id=$1",[other.id])).rows[0].state,"queued");
    const tenant = await db.connect();
    try {
      await tenant.query("BEGIN; CREATE ROLE wa_reader; GRANT SELECT ON retail_online_whatsapp_outbox TO wa_reader; SET LOCAL ROLE wa_reader; SET LOCAL app.current_company_id='812'");
      assert.equal((await tenant.query("SELECT * FROM retail_online_whatsapp_outbox WHERE company_id=811")).rowCount,0);
      assert.equal((await tenant.query("SELECT * FROM retail_online_whatsapp_outbox")).rowCount,1);
    } finally { await tenant.query("ROLLBACK"); tenant.release(); }
  });
  await t.test("bounded rate-limit retries, recipient change cannot redirect a retry", async () => {
    const a = await reserve();
    outcome = {state:"queued",code:"provider_rate_limit"};
    await tick();
    assert.equal((await state(a.id)).state,"queued");
    assert.equal(await tick(),0);
    await due(a.id);
    assert.equal(await runOrderNotificationTick(db,{...env,RETAIL_ONLINE_WHATSAPP_DESTINATIONS:JSON.stringify({811:{...destination,chatId:"123456@g.us"}})},dependencies),0);
    await tick(); await due(a.id); await tick();
    assert.equal((await state(a.id)).state,"failed");
    assert.equal((await state(a.id)).attempts,3);
  });
  await t.test("ambiguous and interrupted sends never replay; rejected or expired orders skipped", async () => {
    const a = await reserve();
    outcome = {state:"uncertain",code:"provider_outcome_unknown"};
    await tick(); assert.equal((await state(a.id)).state,"uncertain");
    const b = await reserve();
    await db.query("UPDATE retail_online_whatsapp_outbox SET state='sending',attempts=1,started_at=now()-interval '6 minutes' WHERE order_id=$1",[b.id]);
    const c = await reserve();
    await db.query("UPDATE retail_online_orders SET created_at=now()-interval '25 hours',expires_at=now()-interval '1 hour' WHERE id=$1",[c.id]);
    const d = await reserve();
    await decideOnlineOrder(db,811,d.id,"staff-test","rejected");
    assert.equal(await tick(),0);
    assert.equal((await state(b.id)).state,"uncertain");
    assert.equal((await state(c.id)).state,"skipped");
    assert.equal((await state(d.id)).state,"skipped");
    assert.equal((await db.query("SELECT quantity FROM retail_variant_inventory WHERE company_id=811")).rows[0].quantity,"30.000000");
  });
});
