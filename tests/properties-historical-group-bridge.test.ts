import {describe,expect,it} from "vitest";
import {projectHistoricalGroupBridge,assertHistoricalPairBridge} from "../server/services/intercompany/payment-core/historicalGroupBridge";
describe("historical group bridge",()=>{
  it("keeps original supplier liabilities on the owner and resale deltas on the individual company pairs",()=>{
    const p=projectHistoricalGroupBridge(1,"-150.00",[{containerId:1,destinationCompanyId:1,landed:"100.00"},{containerId:2,destinationCompanyId:7,landed:"25.00"}]);
    expect(p.erpClearingDelta).toBe("-25.00");
    expect(p.propertiesClearingDelta).toBe("25.00");
    expect(p.pairs[0]).toMatchObject({erpClearingDelta:"-50.00",propertiesClearingDelta:"50.00"});
    expect(p.pairs[1]).toMatchObject({erpClearingDelta:"25.00",propertiesClearingDelta:"-25.00"});
    expect(assertHistoricalPairBridge(p.pairs[1],{before:"0.00",after:"25.00"},{before:"0.00",after:"-25.00"},{receivable:{before:"10.00",after:"35.00"},payable:{before:"-9.00",after:"-34.00"}})).toMatchObject({clearingDifference:"0.00",preexistingResaleDifference:"1.00",manualSettlementRequired:true});
  });
  it("rejects pair discrepancies even when the group net can cancel them",()=>{
    const p=projectHistoricalGroupBridge(1,"-100.00",[{containerId:1,destinationCompanyId:7,landed:"25.00"}]);
    expect(()=>assertHistoricalPairBridge(p.pairs[1],{before:"0.00",after:"24.00"},{before:"0.00",after:"-24.00"})).toThrow();
    expect(()=>assertHistoricalPairBridge(p.pairs[1],{before:"1.00",after:"26.00"},{before:"0.00",after:"-25.00"},{receivable:{before:"0.00",after:"25.00"},payable:{before:"0.00",after:"-25.00"}})).toThrow();
    expect(()=>projectHistoricalGroupBridge(1,"0.00",[{containerId:1,destinationCompanyId:7,landed:"1.00"},{containerId:1,destinationCompanyId:8,landed:"1.00"}])).toThrow();
  });
});
