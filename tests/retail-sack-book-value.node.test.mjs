import test from "node:test";
import assert from "node:assert/strict";
import {allocateRetailSackCost} from "../server/services/retail/retailSackCostAllocation.mjs";
import {planSackOffload} from "../server/services/retail/retailSackOffloadPlan.mjs";
import {valueTrackedSack,reconcileSackBookValue} from "../server/services/retail/retailSackBookValue.mjs";

function source(cost,quantity,id=7){
 const allocation=allocateRetailSackCost(cost,[{rowNumber:2,quantity}]);
 return {locationId:1,quantity,baseTotal:allocation.totalCost,allocation,
  batches:[{sackId:id,rowNumber:2,variantId:3,barcode:"B3",locationId:1,offset:0,quantity,status:"receiving"}]};
}
function move(sackId,sack,selection={mode:"all"},operationId=1){
 const p=planSackOffload(sackId,sack,2,selection);
 return {sack:{...sack,batches:p.batches,offloadState:{destinationLocationId:2,sourceAccountId:10,destinationAccountId:11,
  quantity:p.cumulativeQuantity,exactValue:p.cumulativeValue,bookedValue:p.cumulativeBookedValue}},
  event:{operationId,sackId,fromLocationId:1,toLocationId:2,sourceAccountId:10,destinationAccountId:11,
    movedQuantity:p.movedQuantity,movedValue:p.movedValue,bookedValue:p.bookedValue,cumulativeQuantity:p.cumulativeQuantity,
    cumulativeValue:p.cumulativeValue,cumulativeBookedValue:p.cumulativeBookedValue,movedRanges:p.moved}};
}
const stock=(locationId,quantity,averageCost)=>({variantId:3,locationId,quantity,averageCost});
test("ordinary inventory retains its original aggregate valuation",()=>{
 assert.equal(reconcileSackBookValue("123.456789000000",[],[]).value,"123.456789000000");
 assert.equal(reconcileSackBookValue("-1.50",[],[]).value,"-1.500000000000");
});
test("submission and partial offload do not change total booked inventory",()=>{
 const initial=source("200",200);
 assert.equal(reconcileSackBookValue("200",[stock(1,"200","1")],[{sackId:7,sack:initial,events:[]}]).value,"200.000000000000");
 const moved=move(7,initial,{mode:"partial",lines:[{variantId:3,quantity:80}]});
 assert.equal(reconcileSackBookValue("200",[stock(1,"120","1"),stock(2,"80","1")],[{sackId:7,sack:moved.sack,events:[moved.event]}]).value,"200.000000000000");
});
test("the middle piece of a one-dollar sack retains booked 34 cents after other pieces sell",()=>{
 const full=move(7,source("1",3));
 const r=full.sack.batches[0];
 const sack={...full.sack,batches:[
 {...r,quantity:1,status:"sold",saleItemId:10},
 {...r,offset:1,quantity:1,status:"available"},
 {...r,offset:2,quantity:1,status:"discarded"}]};
 const result=reconcileSackBookValue("0.333333",[stock(2,"1","0.333333")],[{sackId:7,sack,events:[full.event]}]);
 assert.equal(result.value,"0.340000000000");
 assert.equal(result.trackedBookedValue,"0.34");
 assert.equal(result.trackedExactValue,"0.333333000000");
 assert.equal(valueTrackedSack(7,sack,[full.event]).bookedConsumed,"0.66");
});
test("sold stock is removed; a restored range receives its original booked cost",()=>{
 const full=move(7,source("1",3)),r=full.sack.batches[0];
 const sold={...full.sack,batches:[{...r,status:"sold",saleItemId:10}]};
 assert.equal(reconcileSackBookValue("0",[],[{sackId:7,sack:sold,events:[full.event]}]).value,"0.000000000000");
 const restored={...sold,batches:[{...r,quantity:1,status:"sold",saleItemId:10},{...r,offset:1,quantity:1,status:"available"},{...r,offset:2,quantity:1,status:"sold",saleItemId:10}]};
 assert.equal(reconcileSackBookValue("0.333333",[stock(2,"1","0.333333")],[{sackId:7,sack:restored,events:[full.event]}]).value,"0.340000000000");
});
test("mixed legacy and tracked inventory is counted once",()=>{
 const initial=source("200",200),full=move(7,initial);
 const result=reconcileSackBookValue("250",[stock(2,"250","1")],[{sackId:7,sack:full.sack,events:[full.event]}]);
 assert.equal(result.value,"250.000000000000");
 assert.equal(result.trackedBookedValue,"200.00");
});
test("missing range evidence and material aggregate mismatch fail closed",()=>{
 const full=move(7,source("200",200));
 assert.throws(()=>valueTrackedSack(7,full.sack,[]),/coverage/);
 assert.throws(()=>valueTrackedSack(7,full.sack,[{...full.event,cumulativeBookedValue:"199.99"}]),/cumulative/);
 assert.throws(()=>reconcileSackBookValue("199",[stock(2,"199","1")],[{sackId:7,sack:full.sack,events:[full.event]}]),/quantity/);
 assert.throws(()=>reconcileSackBookValue("200",[],[{sackId:7,sack:full.sack,events:[full.event]}]),/missing/);
 assert.throws(()=>reconcileSackBookValue("198",[stock(2,"200","0.99")],[{sackId:7,sack:full.sack,events:[full.event]}]),/reconciliation/);
});
test("fully tracked micro-unit projection dust is removed, not capitalized",()=>{
 const full=move(7,source("1",3));
 const result=reconcileSackBookValue("0.999999",[stock(2,"3","0.333333")],[{sackId:7,sack:full.sack,events:[full.event]}]);
 assert.equal(result.value,"1.000000000000");
 assert.equal(result.projectionResidual,"-0.000001000000");
});
