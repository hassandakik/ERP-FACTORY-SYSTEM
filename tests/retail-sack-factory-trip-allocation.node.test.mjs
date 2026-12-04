import test from "node:test";
import assert from "node:assert/strict";
import {allocateFactorySackTrip} from "../server/services/retail/allocateFactorySackTrip.mjs";
const base={currency:"USD",goodsSubtotal:"300.00",billableChargesTotal:"30.01",discountTotal:"10.01",customerTotal:"320.00",
 bales:[{baleId:3,lineTotal:"200.00"},{baleId:1,lineTotal:"100.00"},{baleId:2,lineTotal:"0.00"}],
 charges:[{id:1,currency:"USD",kind:"BILLABLE",amount:"30.01"},{id:2,currency:"USD",kind:"DISCOUNT",amount:"10.01"},{id:3,currency:"USD",kind:"INTERNAL",amount:"99.00"}]};
test("conserves cents and excludes internal expense regardless of bale order",()=>{
 const lines=allocateFactorySackTrip(base);
 assert.deepEqual(lines,[
  {baleId:1,goodsCost:"100.00",billableChargeCost:"10.00",discountCost:"3.33",payableCost:"106.67"},
  {baleId:2,goodsCost:"0.00",billableChargeCost:"0.00",discountCost:"0.00",payableCost:"0.00"},
  {baleId:3,goodsCost:"200.00",billableChargeCost:"20.01",discountCost:"6.68",payableCost:"213.33"}]);
 assert.deepEqual(allocateFactorySackTrip({...base,bales:[...base.bales].reverse()}),lines);
});
test("allocates charges evenly on zero-value goods and handles a complete discount",()=>{
 const source={...base,goodsSubtotal:"0",billableChargesTotal:"0.02",discountTotal:"0.02",customerTotal:"0",
  bales:base.bales.map(b=>({...b,lineTotal:"0"})),
  charges:[{id:1,currency:"USD",kind:"BILLABLE",amount:"0.02"},{id:2,currency:"USD",kind:"DISCOUNT",amount:"0.02"}]};
 const lines=allocateFactorySackTrip(source);
 assert.deepEqual(lines.map(l=>l.billableChargeCost),["0.00","0.01","0.01"]);
 assert.deepEqual(lines.map(l=>l.payableCost),["0.00","0.00","0.00"]);
});
test("rejects inconsistent, duplicate or foreign-currency evidence",()=>{
 for(const bad of [
  {...base,customerTotal:"321.00"},{...base,goodsSubtotal:"301.00"},{...base,currency:"EUR"},
  {...base,bales:[...base.bales,base.bales[0]]},{...base,charges:[...base.charges,base.charges[0]]},
  {...base,charges:base.charges.filter(c=>c.kind!=="DISCOUNT")},
  {...base,charges:base.charges.map(c=>({...c,currency:"EUR"}))},
  {...base,bales:base.bales.map(b=>({...b,lineTotal:"100.001"}))}
 ])assert.throws(()=>allocateFactorySackTrip(bad));
});
test("zero-charge legacy source retains original goods cost",()=>{
 const lines=allocateFactorySackTrip({...base,billableChargesTotal:"0",discountTotal:"0",customerTotal:"300",charges:[]});
 assert.deepEqual(lines.map(l=>l.payableCost),["100.00","0.00","200.00"]);
});
