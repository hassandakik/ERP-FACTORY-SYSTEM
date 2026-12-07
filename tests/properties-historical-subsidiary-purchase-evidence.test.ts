import { describe,expect,it } from "vitest";
import { verifyLegacySubsidiaryPurchase } from "../server/services/intercompany/historicalPeriodicPurchaseEvidence";
const po={id:1,companyId:20,poNumber:"PO-01",supplierId:7,voucherId:3,currency:"USD",freightPaidBy:"parent",freight:"20.00",freightOwnAccountId:null,freightParentAccountId:9,nativeLineCount:null,historicalExchangeRate:null};
const account=(id:number,companyId:number,code:string,accountType:string)=>({id,companyId,code,accountType,active:true,deletedAt:null});
const voucher=(id:number,companyId:number,voucherType:string,voucherNumber:string)=>({id,companyId,voucherType,voucherNumber,optional:false,deletedAt:null,reversalOfVoucherId:null,currency:"USD",voucherDate:"2026-01-01",effectiveDate:null,totalAmount:"100.00"});
const line=(companyId:number,voucherId:number,ledgerAccountId:number|null,supplierId:number|null,debitAmount:string,creditAmount:string)=>({
  companyId,voucherId,ledgerAccountId,supplierId,bankAccountId:null,fixedAssetId:null,employeeId:null,customerId:null,factorySupplierId:null,
  debitAmount,creditAmount,baseDebitAmount:null,baseCreditAmount:null,transactionCurrency:"USD"
});
const marker={companyId:10,sourceId:"20:PO-01:parent-intercompany",sourceType:"po-import",voucherId:4,idempotencyKey:"infra:po-import:20:PO-01:parent-intercompany"};
const evidence=()=>({
  inventoryCutovers:[{companyId:20,cutover:null},{companyId:10,cutover:null}],
  pos:[{id:1,companyId:20,poNumber:"PO-01",voucherId:3}],supplierMasters:[{id:7,companyId:10}],
  ledgerMasters:[account(8,20,"PURCHASES","Expense"),account(9,10,"FREIGHT","Liability"),account(10,20,"PARENT","Liability"),account(11,10,"CHILD","Asset")],
  settings:[{companyId:20,parentCreditAccountId:10}],links:[{sourceCompanyId:10,destCompanyId:20,sourceLedgerAccountId:11,destLedgerAccountId:10,active:true}],
  voucherRows:[voucher(3,20,"Purchase","LOCAL"),voucher(4,10,"Journal","IC-20-PO-01-123")],
  entries:[line(20,3,8,null,"100.00","0"),line(20,3,10,null,"0","100.00"),
    line(10,4,11,null,"100.00","0"),line(10,4,null,7,"0","80.00"),line(10,4,9,null,"0","20.00")],
  postingMarkers:[],parentMarkers:[marker]
});
describe("legacy subsidiary paired voucher evidence",()=>{
  it("proves the old child credit and parent supplier/freight split without modifying either",()=>{
    expect(verifyLegacySubsidiaryPurchase(evidence(),po,10,"100.00","2026-02-01")).toMatchObject({
      purchaseAccountId:8,parentVoucherId:4,childCreditAccountId:10,parentReceivableAccountId:11,
      supplierCredit:"80.00",freightCredit:"20.00",needsExplicitParentProof:false,postingAuthorized:false
    });
  });
  it("requires explicit reviewed IDs for a legacy number or an unmapped pair",()=>{
    const d=evidence();
    expect(verifyLegacySubsidiaryPurchase({...d,parentMarkers:[]},po,10,"100.00","2026-02-01").needsExplicitParentProof).toBe(true);
    expect(verifyLegacySubsidiaryPurchase({...d,links:[]},po,10,"100.00","2026-02-01").needsExplicitParentProof).toBe(true);
    const proof={voucherId:4,receivableAccountId:11,evidence:"Reviewed original parent journal"};
    expect(verifyLegacySubsidiaryPurchase({...d,parentMarkers:[],links:[]},po,10,"100.00","2026-02-01",proof).needsExplicitParentProof).toBe(false);
    expect(()=>verifyLegacySubsidiaryPurchase(d,po,10,"100.00","2026-02-01",{...proof,voucherId:5})).toThrow();
  });
  it("holds duplicate parent identities, mixed or excess local freight postings and wrong owners",()=>{
    const d=evidence();
    expect(()=>verifyLegacySubsidiaryPurchase({...d,parentMarkers:[marker,{...marker,voucherId:5}]},po,10,"100.00","2026-02-01")).toThrow();
    expect(()=>verifyLegacySubsidiaryPurchase({...d,entries:[...d.entries,line(20,3,8,null,"20","0"),line(20,3,null,7,"0","20")]},po,10,"100.00","2026-02-01")).toThrow();
    expect(()=>verifyLegacySubsidiaryPurchase({...d,entries:d.entries.map(e=>e.voucherId===4&&e.supplierId===7?{...e,supplierId:6}:e)},po,10,"100.00","2026-02-01")).toThrow();
  });
});
