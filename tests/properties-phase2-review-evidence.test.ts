import {describe,it,expect} from "vitest";
import {exactContainerToken,legacyParentNumberMatches,buildPhase2SupplierReview,buildPhase2CreditReview,buildPhase2ParentReview} from "../server/services/intercompany/payment-core/phase2ReviewEvidence";
const supplier=(id:number,companyId:number,name:string,code:string)=>({id,companyId,name,code,taxId:null,active:true,deleted:false});
const po={id:1,companyId:20,containerId:3,poNumber:"PO-290",supplierId:7,voucherId:4,currency:"USD",itemsTotal:"80.00",freight:"20.00",surcharge:"0",fumigation:"0",documentCharges:"0",otherCharges:"0",discount:"0",freightPaidBy:"parent",freightParentAccountId:9,freightOwnAccountId:null};
const voucher=(id:number,companyId:number,voucherType:string,voucherNumber:string,description:string)=>({id,companyId,voucherType,voucherNumber,description,currency:"USD",totalAmount:"100.00",voucherDate:"2026-06-01",effectiveDate:null,optional:false,deletedAt:null,reversalOfVoucherId:null});
const entry=(id:number,voucherId:number,ledgerAccountId:number|null,supplierId:number|null,debitAmount:string,creditAmount:string)=>({id,voucherId,companyId:10,ledgerAccountId,supplierId,bankAccountId:null,fixedAssetId:null,employeeId:null,customerId:null,factorySupplierId:null,debitAmount,creditAmount,baseDebitAmount:null,baseCreditAmount:null,transactionCurrency:"USD",narration:null});
const account=(id:number,companyId:number,accountType:string)=>({id,companyId,name:"Account "+id,accountType,active:true,deletedAt:null});
const docs={supplierMasters:[supplier(7,10,"Old creditor","X")],pos:[po],physical:[{id:3,companyId:20,containerNumber:"ABCD1234567",status:"OTW",deleted:false,offloadDate:null}],voucherRows:[voucher(4,20,"Purchase","P",""),voucher(5,10,"Journal","IC-PO-290-123","ABCD1234567 creditor")],entries:[entry(1,5,8,null,"100","0"),entry(2,5,null,7,"0","80"),entry(3,5,9,null,"0","20")],ledgerMasters:[account(8,10,"Asset"),account(9,10,"Liability"),account(11,20,"Liability")],settings:[{companyId:20,parentCreditAccountId:11}],links:[],parentMarkers:[],policies:[]};
describe("Phase 2 reviewed evidence",()=>{
 it("matches exact historical number and container boundaries",()=>{
   expect(exactContainerToken("PO ABCD1234567 - goods","ABCD1234567")).toBe(true);
   expect(exactContainerToken("ABCD12345670","ABCD1234567")).toBe(false);
   expect(legacyParentNumberMatches("IC-20-PO-290-123",20,"PO-290")).toBe(true);
   expect(legacyParentNumberMatches("IC-PO-2901-123",20,"PO-290")).toBe(false);
 });
 it("resolves a complete parent credit split without authorizing posting",()=>{
   expect(buildPhase2ParentReview(docs,10,"2026-06-02")[0]).toMatchObject({status:"matched-legacy",parentVoucherId:5,parentReceivableAccountId:8,reviewOnly:true});
   expect(buildPhase2ParentReview({...docs,voucherRows:docs.voucherRows.map(v=>v.id===5?{...v,description:"Other"}:v)},10,"2026-06-02")[0].status).toBe("held");
   expect(buildPhase2ParentReview({...docs,entries:docs.entries.map(e=>e.id===3?{...e,creditAmount:"19.99"}:e)},10,"2026-06-02")[0].status).toBe("held");
 });
 it("holds the same parent voucher if reused by two actual PO IDs",()=>{
   const result=buildPhase2ParentReview({...docs,pos:[po,{...po,id:2}]},10,"2026-06-02");
   expect(result.every(r=>r.heldReasons.includes("shared-parent-journal"))).toBe(true);
 });
 it("retains reciprocal link IDs as one economic pair and flags a missing link",()=>{
   const parents=buildPhase2ParentReview(docs,10,"2026-06-02");
   expect(buildPhase2CreditReview(docs,10,[20],parents)[0]).toMatchObject({originalParentReceivableAccountId:8,missingDurableLink:true});
   const links=[{id:1,sourceCompanyId:10,sourceLedgerAccountId:8,destCompanyId:20,destLedgerAccountId:11,active:true},{id:2,sourceCompanyId:20,sourceLedgerAccountId:11,destCompanyId:10,destLedgerAccountId:8,active:true}];
   expect(buildPhase2CreditReview({...docs,links},10,[20],parents)[0]).toMatchObject({originalParentReceivableAccountId:8,reciprocalSamePair:true,heldReasons:[]});
 });
 it("proposes separate creation with no target and holds supplier-partner history",()=>{
   const balances=[{supplierId:7,total:"0.00",matchCandidates:[],balanceByPostingCompany:[]}];
   expect(buildPhase2SupplierReview(docs,balances,10,30,new Map([[20,"erp"]]),[])[0]).toMatchObject({proposedAction:"create",approvalRequired:true});
   expect(buildPhase2SupplierReview(docs,balances,10,30,new Map([[20,"supplier_partner"]]),[])[0].proposedAction).toBe("hold");
   expect(buildPhase2SupplierReview({...docs,supplierMasters:[...docs.supplierMasters,supplier(8,30,"Old creditor","Y")]},balances,10,30,new Map([[20,"erp"]]),[])[0].proposedAction).toBe("hold");
 });
});

it("matches a manual journal number only with exact unique OTW identity and a linked credit pair",()=>{
  const links=[{id:1,sourceCompanyId:10,sourceLedgerAccountId:8,destCompanyId:20,destLedgerAccountId:11,active:true}];
  const manual={...docs,links,voucherRows:docs.voucherRows.map(v=>v.id===5?{...v,voucherNumber:"JOURNAL-1780000000000"}:v)};
  expect(buildPhase2ParentReview(manual,10,"2026-06-02")[0]).toMatchObject({status:"matched-legacy",parentVoucherId:5,parentReceivableAccountId:8});
  expect(buildPhase2ParentReview({...manual,links:[]},10,"2026-06-02")[0].status).toBe("held");
  expect(buildPhase2ParentReview({...manual,physical:[...manual.physical,{...manual.physical[0],id:99}]},10,"2026-06-02")[0].status).toBe("held");
  expect(buildPhase2ParentReview({...manual,physical:manual.physical.map(c=>({...c,status:"Offloaded"}))},10,"2026-06-02")[0].status).toBe("held");
  expect(buildPhase2ParentReview({...manual,voucherRows:manual.voucherRows.map(v=>v.id===5?{...v,description:"OTHER1234567"}:v)},10,"2026-06-02")[0].status).toBe("held");
});
