import {describe,it,expect} from "vitest";
import {projectSupplierTransferBridge,reconcileSupplierClearing,supplierCents,supplierMoney} from "../server/services/intercompany/supplierTransferReconciliation";
describe("supplier migration clearing conservation",()=>{
  it("conserves gross liabilities, advances, and zero balances",()=>{
    const p=projectSupplierTransferBridge([{sourceSupplierId:1,balance:"-100.00"},{sourceSupplierId:2,balance:"15.50"},{sourceSupplierId:3,balance:"0.00"}]);
    expect(p).toMatchObject({supplierCount:3,zeroCount:1,grossPayables:"100.00",grossAdvances:"15.50",signedExternalBalance:"-84.50",sourceClearingDelta:"-84.50",propertiesClearingDelta:"84.50",journalDebitTotalPerCompany:"115.50",groupClearingDifference:"0.00"});
    expect(reconcileSupplierClearing({projected:p,sourceBefore:"0",sourceAfter:"-84.50",targetBefore:"0",targetAfter:"84.50"})).toMatchObject({difference:"0.00",matched:"84.50",manualSettlementRequired:true});
  });
  it("rejects duplicates, sub-cent and a mismatched prior or final clearing balance",()=>{
    expect(()=>projectSupplierTransferBridge([{sourceSupplierId:1,balance:"1"},{sourceSupplierId:1,balance:"2"}])).toThrow();
    expect(()=>supplierCents("0.001")).toThrow();
    expect(supplierMoney(supplierCents("900719925474099.01"))).toBe("900719925474099.01");
    const p=projectSupplierTransferBridge([{sourceSupplierId:1,balance:"-100"}]);
    expect(()=>reconcileSupplierClearing({projected:p,sourceBefore:"1",sourceAfter:"-99",targetBefore:"0",targetAfter:"100"})).toThrow();
    expect(()=>reconcileSupplierClearing({projected:p,sourceBefore:"0",sourceAfter:"-100",targetBefore:"0",targetAfter:"99"})).toThrow();
  });
});