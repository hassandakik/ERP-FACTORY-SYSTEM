import { describe, expect, it } from "vitest";
import { verifyLegacyPeriodicPurchase } from "../server/services/intercompany/payment-core/historicalPeriodicPurchaseEvidence";
const po = {id:1,companyId:10,supplierId:7,voucherId:3,poNumber:"A",currency:"USD",freightPaidBy:"supplier",freight:"20.00",freightOwnAccountId:null,freightParentAccountId:null,nativeLineCount:null,historicalExchangeRate:null};
const line = (ledgerAccountId:number|null,supplierId:number|null,debitAmount:string,creditAmount:string) => ({
  companyId:10,voucherId:3,ledgerAccountId,supplierId,bankAccountId:null,fixedAssetId:null,employeeId:null,
  customerId:null,factorySupplierId:null,debitAmount,creditAmount,baseDebitAmount:null,baseCreditAmount:null,transactionCurrency:"USD"
});
const evidence = () => ({
  inventoryCutovers:[{companyId:10,cutover:null}],pos:[{id:1,voucherId:3}],supplierMasters:[{id:7,companyId:10}],
  ledgerMasters:[{id:8,companyId:10,code:"PURCHASES",active:true,deletedAt:null},{id:9,companyId:10,code:"FREIGHT",active:true,deletedAt:null}],
  voucherRows:[{id:3,companyId:10,voucherType:"Purchase",voucherNumber:"P",optional:false,deletedAt:null,reversalOfVoucherId:null,currency:"USD",voucherDate:"2026-01-01",effectiveDate:null,totalAmount:"100.00"}],
  entries:[line(8,null,"100.00","0"),line(null,7,"0","100.00")],postingMarkers:[],parentMarkers:[]
});
describe("periodic PO voucher evidence",()=>{
  it("proves a supplier-paid purchase without authorizing a posting",()=>{
    expect(verifyLegacyPeriodicPurchase(evidence(),po,"100.00","2026-02-01")).toMatchObject({gross:"100.00",supplierCredit:"100.00",freightCredit:"0.00",postingAuthorized:false});
  });
  it("proves exact original parent-paid freight without treating freight as supplier debt",()=>{
    const d=evidence();d.entries=[line(8,null,"100.00","0"),line(null,7,"0","80.00"),line(9,null,"0","20.00")];
    expect(verifyLegacyPeriodicPurchase(d,{...po,freightPaidBy:"parent",freightParentAccountId:9},"100.00","2026-02-01")).toMatchObject({supplierCredit:"80.00",freightCredit:"20.00",freightAccountId:9});
    expect(()=>verifyLegacyPeriodicPurchase(d,{...po,freightPaidBy:"parent",freightParentAccountId:8},"100.00","2026-02-01")).toThrow();
  });
  it("holds missing cutover capture, existing GIT identity, foreign supplier and amount mismatch",()=>{
    const d=evidence();
    expect(()=>verifyLegacyPeriodicPurchase({...d,inventoryCutovers:[]},po,"100.00","2026-02-01")).toThrow();
    expect(()=>verifyLegacyPeriodicPurchase({...d,postingMarkers:[{companyId:10,sourceType:"perpetual-po-git",sourceId:"1"}]},po,"100.00","2026-02-01")).toThrow();
    expect(()=>verifyLegacyPeriodicPurchase({...d,supplierMasters:[{id:7,companyId:11}]},po,"100.00","2026-02-01")).toThrow();
    expect(()=>verifyLegacyPeriodicPurchase(d,po,"100.01","2026-02-01")).toThrow();
  });
  it("holds a reversed voucher, extra counterpart, cross-company line and subcent cost",()=>{
    const d=evidence();
    expect(()=>verifyLegacyPeriodicPurchase({...d,voucherRows:[...d.voucherRows,{...d.voucherRows[0],id:4,reversalOfVoucherId:3}]},po,"100.00","2026-02-01")).toThrow();
    expect(()=>verifyLegacyPeriodicPurchase({...d,entries:[...d.entries,line(9,null,"0","1")]},po,"100.00","2026-02-01")).toThrow();
    expect(()=>verifyLegacyPeriodicPurchase({...d,entries:[{...d.entries[0],companyId:11},d.entries[1]]},po,"100.00","2026-02-01")).toThrow();
    expect(()=>verifyLegacyPeriodicPurchase(d,po,"100.001","2026-02-01")).toThrow();
  });
});
