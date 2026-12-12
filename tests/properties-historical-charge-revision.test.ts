import {describe,expect,it} from "vitest";
import {planHistoricalCostSplit,normalizeHistoricalCharges} from "../server/services/intercompany/historical-linked-trade-edit/historicalPoCostAdjustment";

const before={freight:"9230.71",surcharge:"0.00",fumigation:"0.00",documentCharges:"70.00",discount:"0.00",otherCharges:"0.00"};
describe("Historical PO creditor split",()=>{
  it("charges only the changed parent freight to the mapped creditor",()=>{
    const p=planHistoricalCostSplit({before,after:{...before,freight:"9330.71"},goodsBefore:"51620.15",goodsAfter:"51620.15",parentFreight:true});
    expect(p).toMatchObject({landed:"61020.86",totalDelta:"100.00",freightDelta:"100.00",supplierDelta:"0.00",changed:["freight"]});
  });
  it("keeps supplier-paid freight with the supplier",()=>{
    const p=planHistoricalCostSplit({before,after:{...before,freight:"9330.71"},goodsBefore:"51620.15",goodsAfter:"51620.15",parentFreight:false});
    expect(p).toMatchObject({totalDelta:"100.00",freightDelta:"0.00",supplierDelta:"100.00"});
  });
  it("preserves separate creditors even when total landed cost is unchanged",()=>{
    const p=planHistoricalCostSplit({before,after:{...before,freight:"9330.71",discount:"100.00"},goodsBefore:"51620.15",goodsAfter:"51620.15",parentFreight:true});
    expect(p).toMatchObject({landed:"60920.86",totalDelta:"0.00",freightDelta:"100.00",supplierDelta:"-100.00"});
  });
  it("handles simultaneous goods and miscellaneous charge adjustments",()=>{
    const p=planHistoricalCostSplit({before,after:{...before,surcharge:"20.00",fumigation:"15.00",documentCharges:"80.00",discount:"5.00",otherCharges:"10.00"},goodsBefore:"51620.15",goodsAfter:"51730.15",parentFreight:true});
    expect(p).toMatchObject({goodsDelta:"110.00",chargeDelta:"50.00",totalDelta:"160.00",freightDelta:"0.00",supplierDelta:"160.00"});
  });
  it("rejects invalid charge amounts",()=>{
    for(const freight of ["-1","0.001","NaN","1e3"])expect(()=>normalizeHistoricalCharges({...before,freight})).toThrow();
  });
});
