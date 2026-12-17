import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Pool } from "pg";
import { reserveOnlineOrder, decideOnlineOrder } from "../../server/services/retail/onlineOrders";
import { readOnlineOrderInbox } from "../../server/services/retail/onlineOrderStaffInbox";

test("staff inbox and decisions against migrated PostgreSQL", async(t)=>{
  const url=new URL(process.env.DATABASE_URL??"");
  assert.ok(["localhost","127.0.0.1"].includes(url.hostname)&&url.pathname==="/retail_order_test");
  const db=new Pool({connectionString:url.href});
  t.after(()=>db.end());
  let n=0;
  const form=(variantId=1,quantity=1)=>({requestId:randomUUID(),name:"Staff test customer",phone:"+96174000"+String(++n).padStart(4,"0"),area:"Test area",fulfillment:"delivery",address:"Test address",notes:"Synthetic",items:[{variantId,quantity}]});
  const inbox=(company:number,status:"all"|"pending"|"approved"|"expired"="all",search="",page=1)=>readOnlineOrderInbox(db,company,{status,search,page});
  const hold=async(id:string)=>Number((await db.query("SELECT coalesce(sum(a.quantity),0) AS quantity FROM retail_online_allocations a JOIN retail_online_orders o ON o.company_id=a.company_id AND o.id=a.order_id WHERE o.id=$1 AND (o.status='approved' OR (o.status='pending' AND expires_at>statement_timestamp()))",[id])).rows[0].quantity);
  const order=await reserveOnlineOrder(db,801,form(1,2));
  const foreign=await reserveOnlineOrder(db,802,form(3));
  await t.test("bounded and company-scoped customer inbox, allocations and notification status",async()=>{
    const page=await inbox(801,"pending",order.id);
    assert.equal(page.orders.length,1);
    const row=page.orders[0];
    assert.equal(row.customer_name,"Staff test customer");
    assert.equal(row.address,"Test address");
    assert.equal(row.total_pieces,2);
    assert.equal(row.notification_state,"queued");
    assert.equal(row.allocations.reduce((s,a)=>s+a.quantity,0),2);
    assert.ok(row.allocations.every(a=>a.variant_id===1));
    assert.equal((await inbox(801,"all",foreign.id)).orders.length,0);
    assert.equal((await inbox(802,"all",order.id)).orders.length,0);
    assert.equal((await inbox(802,"all",foreign.id)).orders.length,1);
    assert.ok(!JSON.stringify(row).includes("request_hash")&&!JSON.stringify(row).includes("unit_price")&&!JSON.stringify(row).includes("code_hash"));
    await assert.rejects(decideOnlineOrder(db,802,order.id,"staff-test","rejected","wrong company"),/unavailable/);
  });
  await t.test("concurrent approval idempotency, hold retention, cancellation and durable history",async()=>{
    const initial=(await db.query("SELECT sum(quantity) AS total FROM retail_variant_inventory WHERE company_id=801")).rows[0].total;
    const [a,b]=await Promise.all([decideOnlineOrder(db,801,order.id,"staff-test","approved"),decideOnlineOrder(db,801,order.id,"staff-test","approved")]);
    assert.deepEqual(a,b);
    assert.equal(await hold(order.id),2);
    assert.equal((await inbox(801,"approved",order.id)).orders[0].decisions.length,1);
    await db.query("UPDATE retail_online_orders SET created_at=now()-interval '25 hours',expires_at=now()-interval '1 hour' WHERE id=$1",[order.id]);
    assert.equal(await hold(order.id),2);
    await decideOnlineOrder(db,801,order.id,"staff-test","cancelled","Customer cancelled");
    assert.equal(await hold(order.id),0);
    const result=(await inbox(801,"all",order.id)).orders[0];
    assert.deepEqual(result.decisions.map(e=>e.decision),["approved","cancelled"]);
    assert.equal(result.decisions[1].reason,"Customer cancelled");
    assert.equal((await db.query("SELECT sum(quantity) AS total FROM retail_variant_inventory WHERE company_id=801")).rows[0].total,initial);
    await assert.rejects(decideOnlineOrder(db,801,order.id,"staff-test","approved"),/unavailable/);
  });
  await t.test("rejection and exact expired status release availability; stale approvals refused",async()=>{
    const denied=await reserveOnlineOrder(db,801,form());
    await decideOnlineOrder(db,801,denied.id,"staff-test","rejected","Cannot fulfill");
    assert.equal(await hold(denied.id),0);
    const due=await reserveOnlineOrder(db,801,form());
    await db.query("UPDATE retail_online_orders SET created_at=now()-interval '25 hours',expires_at=now()-interval '1 hour' WHERE id=$1",[due.id]);
    assert.equal((await inbox(801,"expired",due.id)).orders[0].status,"expired");
    assert.equal((await inbox(801,"pending",due.id)).orders.length,0);
    await assert.rejects(decideOnlineOrder(db,801,due.id,"staff-test","approved"),/expired/);
    assert.equal(await hold(due.id),0);
  });
  await t.test("approval waits for inventory writers and rechecks the deadline", async () => {
    const due=await reserveOnlineOrder(db,801,form());
    await db.query("UPDATE retail_online_orders SET expires_at=now()+interval '200 milliseconds' WHERE id=$1",[due.id]);
    const locker=await db.connect();
    try {
      await locker.query("BEGIN");
      await locker.query("SELECT id FROM retail_variant_inventory WHERE company_id=801 AND variant_id=1 FOR UPDATE");
      const approval=decideOnlineOrder(db,801,due.id,"staff-test","approved");
      const expected=assert.rejects(approval,/expired/);
      await new Promise(resolve=>setTimeout(resolve,350));
      await locker.query("COMMIT");
      await expected;
      assert.equal(await hold(due.id),0);
    } finally {
      await locker.query("ROLLBACK");
      locker.release();
    }
  });
});
