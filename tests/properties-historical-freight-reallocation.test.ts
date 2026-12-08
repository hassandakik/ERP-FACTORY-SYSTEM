import { describe, expect, it } from "vitest";
import { historicalFreightReallocation, normalizeFreightCreditor, type FreightCreditor } from "../shared/historicalFreightReallocation";

const supplier:FreightCreditor={payer:"supplier",accountId:null};
const first:FreightCreditor={payer:"parent",accountId:24};
const second:FreightCreditor={payer:"parent",accountId:3};
const plan=(before:FreightCreditor,after:FreightCreditor,oldFreight:string,newFreight:string,totalDelta:string)=>
  historicalFreightReallocation({before,after,oldFreight,newFreight,totalDelta});
describe("Historical freight creditor reallocation",()=>{
  it("moves only the unpaid freight to the new creditor without a landed-cost change",()=>{
    expect(plan(supplier,first,"1200","1200","0")).toMatchObject({
      changed:true,supplierDelta:"-1200.00",freightDelta:"1200.00",freightLegs:[{accountId:24,amount:"1200.00"}],
    });
    expect(plan(first,supplier,"1200","1200","0")).toMatchObject({
      changed:true,supplierDelta:"1200.00",freightDelta:"-1200.00",freightLegs:[{accountId:24,amount:"-1200.00"}],
    });
  });
  it("preserves both distinct ledger legs even when their net is zero",()=>{
    expect(plan(first,second,"1200","1200","0")).toMatchObject({
      changed:true,supplierDelta:"0.00",freightDelta:"0.00",
      freightLegs:[{accountId:3,amount:"1200.00"},{accountId:24,amount:"-1200.00"}],
    });
  });
  it("routes subsequent price and freight deltas to the effective creditor",()=>{
    expect(plan(first,first,"1200","1250","75")).toMatchObject({
      changed:false,supplierDelta:"25.00",freightDelta:"50.00",freightLegs:[{accountId:24,amount:"50.00"}],
    });
    expect(plan(first,first,"1250","1200","-75")).toMatchObject({
      changed:false,supplierDelta:"-25.00",freightDelta:"-50.00",freightLegs:[{accountId:24,amount:"-50.00"}],
    });
    expect(plan(supplier,first,"1200","1300","100")).toMatchObject({supplierDelta:"-1200.00",freightDelta:"1300.00"});
    expect(plan(first,supplier,"1200","1000","-200")).toMatchObject({supplierDelta:"1000.00",freightDelta:"-1200.00"});
  });
  it("allows a zero-cost creditor correction and preserves exact cents at scale",()=>{
    expect(plan(first,second,"0","0","0")).toMatchObject({changed:true,supplierDelta:"0.00",freightLegs:[]});
    expect(plan(first,first,"0.01","0.01","0")).toMatchObject({changed:false,freightLegs:[]});
    expect(plan(supplier,supplier,"10.01","9.99","-0.02")).toMatchObject({supplierDelta:"-0.02",freightLegs:[]});
    expect(plan(first,second,"99999999999999.99","99999999999999.99","0").freightLegs).toEqual([
      {accountId:3,amount:"99999999999999.99"},{accountId:24,amount:"-99999999999999.99"},
    ]);
  });
  it("rejects invalid creditor identities and non-exact amounts",()=>{
    for(const v of [null,{}, {payer:"parent",accountId:0},{payer:"parent",accountId:1.5},
      {payer:"parent",accountId:2147483648},{payer:"supplier",accountId:24},{payer:"own",accountId:24}])
      expect(()=>normalizeFreightCreditor(v)).toThrow();
    for(const v of ["-0.01","1.001","foo","1e2"])
      expect(()=>plan(supplier,first,v,"0","0")).toThrow();
  });
});
