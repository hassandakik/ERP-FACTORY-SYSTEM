import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Pool } from "pg";
import { purgeOldPhoneChallenges, requestOrderPhoneCode, reserveVerifiedOnlineOrder } from "../../server/services/retail/onlineOrderPhoneVerification";

test("verified guest checkout on disposable PostgreSQL", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/retail_order_test");
  const db = new Pool({ connectionString: url.href });
  t.after(() => db.end());
  const secret = "local-test-otp-key-".repeat(3);
  const codes = new Map<string,string>();
  let sends = 0;
  const send = async (phone:string, code:string) => {
    sends++;
    assert.match(code,/^\d{6}$/);
    codes.set(phone, code);
    return true;
  };
  let n = 0;
  const form = (quantity=1) => ({
    requestId: randomUUID(), phone: "+96172000"+String(++n).padStart(4,"0"),
    name:"Verified buyer", area:"Synthetic", fulfillment:"pickup",
    items:[{variantId:1,quantity}],
  });
  const request = (o: ReturnType<typeof form>, company=801) =>
    requestOrderPhoneCode(db,company,{action:"request-code",requestId:o.requestId,phone:o.phone},secret,send);
  const submit = (o: ReturnType<typeof form>, code: string, company=801) =>
    reserveVerifiedOnlineOrder(db,company,o,code,secret);
  const challenge = async (id:string) => (await db.query("SELECT * FROM retail_online_phone_challenges WHERE company_id=801 AND request_id=$1",[id])).rows[0];
  const wrong = (code:string)=>code==="000000"?"111111":"000000";
  await t.test("no bypass; duplicate issuance sends once; proof bound to company, phone and request", async () => {
    const o = form();
    await assert.rejects(submit(o,"123456"),/verification required/);
    const initial = sends;
    await Promise.all([request(o),request(o)]);
    assert.equal(sends,initial+1);
    const code = codes.get(o.phone)!;
    assert.notEqual((await challenge(o.requestId)).code_hash,code);
    assert.equal((await challenge(o.requestId)).code_hash.length,64);
    await assert.rejects(submit(o,code,802),/verification required/);
    await assert.rejects(submit({...o,phone:"+96173123456"},code),/verification required/);
    await assert.rejects(submit({...o,requestId:randomUUID()},code),/verification required/);
    const [a,b] = await Promise.all([submit(o,code),submit(o,code)]);
    assert.deepEqual(a,b);
    assert.ok((await challenge(o.requestId)).consumed_at);
    assert.equal((await db.query("SELECT * FROM retail_online_orders WHERE request_id=$1",[o.requestId])).rowCount,1);
    await assert.rejects(submit({...o,name:"changed"},code),/conflict/);
    await assert.rejects(submit(o,wrong(code)),/verification required/);
    // Free test stock for later cases.
    await db.query("UPDATE retail_online_orders SET status='rejected' WHERE id=$1",[a.id]);
  });
  await t.test("five durable failed guesses, expiry, resend cooldown and invalidation", async () => {
    const o = form();
    await request(o);
    const code=codes.get(o.phone)!;
    await assert.rejects(request({...o,requestId:randomUUID()}),/rate limit/);
    for (let i=0;i<5;i++) await assert.rejects(submit(o,wrong(code)),/verification required/);
    assert.equal((await challenge(o.requestId)).attempts,5);
    await assert.rejects(submit(o,code),/verification required/);
    await db.query("UPDATE retail_online_phone_challenges SET created_at=now()-interval '61 seconds' WHERE request_id=$1",[o.requestId]);
    const second={...o,requestId:randomUUID()};
    await request(second);
    assert.ok((await challenge(o.requestId)).revoked_at);
    await db.query("UPDATE retail_online_phone_challenges SET created_at=now()-interval '6 minutes',expires_at=now()-interval '1 minute' WHERE request_id=$1",[second.requestId]);
    await assert.rejects(submit(second,codes.get(o.phone)!),/verification required/);
    const third={...o,requestId:randomUUID()};
    await request(third);
    await db.query("UPDATE retail_online_phone_challenges SET created_at=now()-interval '61 seconds' WHERE request_id=$1",[third.requestId]);
    await assert.rejects(request({...o,requestId:randomUUID()}),/rate limit/);
  });
  await t.test("stock failure rolls back consumption and can retry with the same code", async () => {
    const o=form(100);
    await request(o);
    const code=codes.get(o.phone)!;
    await assert.rejects(submit(o,code),/Insufficient/);
    assert.equal((await challenge(o.requestId)).consumed_at,null);
    const order=await submit({...o,items:[{variantId:1,quantity:1}]},code);
    assert.ok(order.id);
    assert.ok((await challenge(o.requestId)).consumed_at);
    await db.query("UPDATE retail_online_orders SET status='rejected' WHERE id=$1",[order.id]);
  });
  await t.test("tenant RLS, old challenge purge and no automatic replay of failed sends", async () => {
    const o=form();
    const input={action:"request-code" as const,requestId:o.requestId,phone:o.phone};
    const fail=async()=>{sends++;return false;};
    const initial=sends;
    assert.equal(await requestOrderPhoneCode(db,801,input,secret,fail),false);
    assert.equal(await requestOrderPhoneCode(db,801,input,secret,fail),true);
    assert.equal(sends,initial+1);
    const tenant=await db.connect();
    try {
      await tenant.query("BEGIN; CREATE ROLE otp_reader; GRANT SELECT ON retail_online_phone_challenges TO otp_reader; SET LOCAL ROLE otp_reader; SET LOCAL app.current_company_id='802'");
      assert.equal((await tenant.query("SELECT * FROM retail_online_phone_challenges")).rowCount,0);
    } finally {await tenant.query("ROLLBACK");tenant.release();}
    await db.query("UPDATE retail_online_phone_challenges SET created_at=now()-interval '50 hours',expires_at=now()-interval '49 hours' WHERE request_id=$1",[o.requestId]);
    await purgeOldPhoneChallenges(db);
    assert.equal(await challenge(o.requestId),undefined);
  });
});
