import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { db, pool } from "../../server/db";
import { reserveOnlineOrder, decideOnlineOrder } from "../../server/services/retail/onlineOrders";
import { fulfillOnlineOrderTx } from "../../server/services/retail/onlineOrderFulfillment";
import type { RetailSaleInput } from "../../server/services/retail/retail-sale/retailSaleServiceLoadSaleResponse";
import { readOnlineOrderInbox } from "../../server/services/retail/onlineOrderStaffInbox";

test("online order POS fulfillment on disposable PostgreSQL", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost","127.0.0.1"].includes(url.hostname) && url.pathname === "/retail_order_test");
  t.after(() => pool.end());
  await pool.query("UPDATE retail_online_orders SET status='cancelled' WHERE status IN ('pending','approved')");
  await pool.query("UPDATE retail_variant_inventory SET quantity=2,average_cost=4 WHERE company_id=801 AND variant_id=1 AND location_id IN (1,2)");
  const order = await reserveOnlineOrder(pool,801,{requestId:randomUUID(),name:"Paid customer",phone:"+96171999999",area:"Test",fulfillment:"pickup",items:[{variantId:1,quantity:4}]});
  const input = (locationId:number):RetailSaleInput => ({
    companyId:801,locationId,idempotencyKey:randomUUID(),userId:"staff-test",canSellNegativeStock:false,
    items:[{variantId:1,quantity:2}],payments:[{method:"cash",amount:25}],
  });
  const first=input(1), second=input(2);
  const fulfill=(i:RetailSaleInput,hash="same")=>db.transaction(tx=>fulfillOnlineOrderTx(tx,order.id,hash,i));
  const stock=async()=> (await pool.query("SELECT location_id,quantity::int FROM retail_variant_inventory WHERE company_id=801 AND variant_id=1 AND location_id IN (1,2) ORDER BY location_id")).rows.map(r=>r.quantity);
  const hold=async()=> (await pool.query("SELECT location_id,reserved::int FROM retail_active_holds WHERE company_id=801 AND variant_id=1 ORDER BY location_id")).rows.map(r=>r.reserved);
  await t.test("pending, cross-tenant, incorrect quantities and failed payment cannot consume holds",async()=>{
    await assert.rejects(fulfill(first));
    await decideOnlineOrder(pool,801,order.id,"staff-test","approved");
    await assert.rejects(fulfill({...first,companyId:802}));
    await assert.rejects(fulfill({...first,items:[{variantId:1,quantity:1}]}),/exact reserved/);
    await assert.rejects(fulfill({...first,payments:[{method:"cash",amount:1}]}),/payments.*must equal/);
    assert.deepEqual(await stock(),[2,2]);
    assert.deepEqual(await hold(),[2,2]);
    assert.equal((await pool.query("SELECT * FROM retail_online_fulfillments")).rowCount,0);
    assert.equal((await pool.query("SELECT * FROM retail_pos_sales WHERE company_id=801")).rowCount,0);
  });
  await t.test("concurrent payment retry posts one real POS sale, preserves other location hold",async()=>{
    const [a,b]=await Promise.all([fulfill(first),fulfill(first)]);
    assert.equal(a.saleId,b.saleId);
    assert.notEqual(a.replayed,b.replayed);
    assert.deepEqual(await stock(),[0,2]);
    assert.deepEqual(await hold(),[2]);
    await assert.rejects(fulfill(first,"different"),/already fulfilled/);
    const sale=(await pool.query("SELECT customer_name,total_amount,accounting_voucher_id FROM retail_pos_sales WHERE id=$1",[a.saleId])).rows[0];
    assert.equal(sale.customer_name,"Paid customer");
    assert.equal(Number(sale.total_amount),25);
    assert.ok(sale.accounting_voucher_id);
    assert.equal((await pool.query("SELECT * FROM retail_pos_payments WHERE sale_id=$1",[a.saleId])).rowCount,1);
    assert.equal((await readOnlineOrderInbox(pool,801,{status:"approved",search:order.id,page:1})).orders[0].fulfillments.length,1);
    await assert.rejects(pool.query("UPDATE retail_variant_inventory SET quantity=0 WHERE company_id=801 AND variant_id=1 AND location_id=2"),/reserved/);
  });
  await t.test("remaining location completes order, retry safe, no cancellation or duplicate sale",async()=>{
    const a=await fulfill(second);
    assert.deepEqual(await stock(),[0,0]);
    assert.deepEqual(await hold(),[]);
    assert.equal((await readOnlineOrderInbox(pool,801,{status:"completed",search:order.id,page:1})).orders[0].fulfillments.length,2);
    assert.deepEqual(await fulfill(second),{saleId:a.saleId,replayed:true});
    await assert.rejects(decideOnlineOrder(pool,801,order.id,"staff-test","cancelled","no"),/unavailable/);
    assert.equal((await pool.query("SELECT * FROM retail_pos_sales WHERE company_id=801")).rowCount,2);
  });
});
