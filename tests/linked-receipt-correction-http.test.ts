import bcrypt from "bcryptjs";
import request from "supertest";
import {afterEach, describe, expect, it, vi} from "vitest";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { rolledBackApp } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { receiveLinkedTrade } from "../server/services/intercompany/receipt";

afterEach(()=>vi.unstubAllEnvs());

describe("linked receipt correction through the signed-in ERP",()=>{
  it.each(["correct-date","suspend","short-ledger"])("%s preserves the original posted receipt",action=>withRolledBackPool(async(client)=>{
    vi.stubEnv("LINKED_RECEIPT_CORRECTION_ENABLED",undefined);
    const w=await createIntercompanyTradeWorld(client);
    const t=await w.trade("A");
    const locationId=await w.one(`INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Receipt Yard') RETURNING id`,
      [w.destinationCompanyId,w.tag+"Y"]);
    const inventoryAccountId=await w.one(`INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id`,[w.destinationCompanyId]);
    const original="2026-06-20";
    if(action==="short-ledger"){
      await w.q(`INSERT INTO canonical_stock_movements
        (company_id,stock_item_id,location_id,quantity_delta,unit_cost,movement_kind,source_type,source_id,idempotency_key,occurred_at)
        VALUES ($1,$2,$3,-1,100,'issue','legacy-test','predecessor',$4,'2026-06-19T12:00:00Z')`,
        [w.destinationCompanyId,w.stockItemId,locationId,"predecessor-"+w.tag]);
    }
    const receipt=await receiveLinkedTrade({
      tradeId:t.tradeId,expectedVersion:1,requestKey:"linked-correction-original-"+w.tag,postingDate:original,locationId,inventoryAccountId,
      arrivalEvidence:"Gate pass 4411 signed",reason:"Container arrived",confirmPhysicalArrival:true,confirmNoAdditionalUnpostedCharges:true,
    },w.identity(w.destinationCompanyId));
    const pass="receipt-correction-test-pass";
    await w.q(`UPDATE users SET password=$1 WHERE id=$2`,[await bcrypt.hash(pass,4),w.userId]);
    const [{username}]=await w.q<{username:string}>(`SELECT username FROM users WHERE id=$1`,[w.userId]);
    const agent=request.agent(await rolledBackApp());
    const login=await agent.post("/api/auth/login").set("X-Forwarded-For","10.77.29.50").send({username,password:pass});
    expect(login.status,login.text).toBe(200);
    const selected=await agent.post("/api/auth/set-company").send({companyId:w.destinationCompanyId});
    expect(selected.status,selected.text).toBe(200);
    const path=`/api/offloads/-${receipt.receiptId}`;
    const key="linked-correction-http-"+w.tag;
    const body={clientRequestId:key,linkedReceipt:{action:action==="short-ledger"?"suspend":action,expectedVersion:1,expectedPostingDate:original,
      ...(action==="correct-date"?{postingDate:"2026-06-21"}:{}),reason:"Correct paper receipt date"}};
    const correction=await agent.post(path+"/toggle-optional").send(body);
    if(action==="short-ledger"){
      expect(correction.status,correction.text).toBe(409);
      expect(correction.body.code).toBe("LINKED_RECEIPT_CANONICAL_BALANCE");
      expect(correction.body.message).toMatch(/0 available.*requires 1/);
      const receipts=await w.q(`SELECT id FROM intercompany_audit_events WHERE event_key=$1`,
        [`ic-linked-receipt-lifecycle:${receipt.receiptId}:2`]);
      expect(receipts).toEqual([]);
      return;
    }
    expect(correction.status,correction.text).toBe(200);
    expect(correction.body).toMatchObject(action==="correct-date"?{state:"active",version:2,postingDate:"2026-06-21"}
      :{state:"suspended",version:2,postingDate:null});
    const detail=await agent.get(path);
    expect(detail.status,detail.text).toBe(200);
    expect(detail.body.linkedReceiptCorrectionAvailable).toBe(true);
    expect(detail.body).toMatchObject(action==="correct-date"?{offloadedAt:"2026-06-21",optional:false}:{optional:true});
    const projected=await agent.get("/api/containers/active");
    expect(projected.status,projected.text).toBe(200);
    expect(projected.body.find((container:{id:number})=>container.id===t.containerId)?.status).toBe(action==="correct-date"?"OFFLOADED":"OTW");
    const countDaybookOffloads=async(day:string)=>{
      const response=await agent.get("/api/daybook").query({startDate:day,endDate:day,page:1,limit:100});
      expect(response.status,response.text).toBe(200);
      return response.body.items.filter((row:{_type:string;data:{id:number}})=>row._type==="offload"&&row.data.id===-receipt.receiptId).length;
    };
    expect(await countDaybookOffloads(original)).toBe(0);
    expect(await countDaybookOffloads("2026-06-21")).toBe(action==="correct-date"?1:0);
    const replay=await agent.post(path+"/toggle-optional").send(body);
    expect(replay.status,replay.text).toBe(200);
    expect(replay.body.replayed).toBe(true);
    const [row]=await w.q<{postingDate:string; events:number}>(`
      SELECT posting_date::text "postingDate",
        (SELECT count(*)::int FROM intercompany_audit_events WHERE event_key=$2) AS events
      FROM intercompany_destination_receipts WHERE id=$1`,[receipt.receiptId,`ic-linked-receipt-lifecycle:${receipt.receiptId}:2`]);
    expect(row).toEqual({postingDate:original,events:1});
    if(action==="suspend"){
      const before=await w.q(`SELECT quantity::text FROM inventory WHERE company_id=$1 AND location_id=$2`,[w.destinationCompanyId,locationId]);
      expect(before).toEqual([]);
      const restore=await agent.post(path+"/toggle-optional").send({
        clientRequestId:key+"-restore",linkedReceipt:{action:"restore",expectedVersion:2,expectedPostingDate:original,reason:"Confirm physical goods"},
      });
      expect(restore.status,restore.text).toBe(200);
      expect(restore.body).toMatchObject({state:"active",version:3,optional:false});
      const after=await w.q<{quantity:string}>(`SELECT quantity::text FROM inventory WHERE company_id=$1 AND location_id=$2`,[w.destinationCompanyId,locationId]);
      expect(after).toEqual([{quantity:"1.000"}]);
      const restored=await agent.get(path);
      expect(restored.body).toMatchObject({offloadedAt:restore.body.postingDate,optional:false});
      expect(await countDaybookOffloads(restore.body.postingDate)).toBe(1);
    }
  }),60_000);
});
