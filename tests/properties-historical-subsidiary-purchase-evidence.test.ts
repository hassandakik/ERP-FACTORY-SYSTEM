import { describe,expect,it } from "vitest";
import { verifyLegacySubsidiaryPurchase } from "../server/services/intercompany/payment-core/historicalPeriodicPurchaseEvidence";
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

describe("already corrected subsidiary duplicate freight",()=>{
  const corrected=()=>{
    const d=evidence();
    return {...d,parentMarkers:[],voucherRows:[
      {...d.voucherRows[0],totalAmount:"120.00"},
      {...d.voucherRows[1],voucherNumber:"IC-20-PO-01-SQLFIX-20260102"},
      {...voucher(5,20,"Journal","INTERCO-PO-01"),totalAmount:"80.00"},
      {...voucher(6,20,"Journal","RECLASS-PO-01"),totalAmount:"20.00",voucherDate:"2026-01-02"},
    ],entries:[
      line(20,3,8,null,"100.00","0"),line(20,3,null,7,"0","100.00"),
      line(20,3,8,null,"20.00","0"),line(20,3,10,null,"0","20.00"),
      ...d.entries.filter(e=>e.voucherId===4),
      line(20,5,null,7,"80.00","0"),line(20,5,10,null,"0","80.00"),
      line(20,6,null,7,"20.00","0"),line(20,6,8,null,"0","20.00"),
    ]};
  };
  const reviewed={voucherId:4,receivableAccountId:11,evidence:"Existing owner-reviewed historical correction journals",localCorrectionVoucherIds:[5,6]};
  it("accepts a proven existing transfer and duplicate freight reversal without posting another correction",()=>{
    expect(verifyLegacySubsidiaryPurchase(corrected(),po,10,"100.00","2026-02-01",reviewed)).toMatchObject({
      localCorrectionVoucherIds:[5,6],gross:"100.00",supplierCredit:"80.00",freightCredit:"20.00",postingAuthorized:false,needsExplicitParentProof:false
    });
  });
  it("rejects missing, repeated, wrong or reversed correction evidence",()=>{
    expect(()=>verifyLegacySubsidiaryPurchase(corrected(),po,10,"100.00","2026-02-01")).toThrow();
    for(const ids of [[5],[5,5],[5,4],[5,99]])expect(()=>verifyLegacySubsidiaryPurchase(corrected(),po,10,"100.00","2026-02-01",{...reviewed,localCorrectionVoucherIds:ids})).toThrow();
    const d=corrected();
    expect(()=>verifyLegacySubsidiaryPurchase({...d,entries:d.entries.map(e=>e.voucherId===6&&e.ledgerAccountId===8?{...e,creditAmount:"19.99"}:e)},po,10,"100.00","2026-02-01",reviewed)).toThrow();
    expect(()=>verifyLegacySubsidiaryPurchase({...d,voucherRows:d.voucherRows.map(v=>v.id===6?{...v,optional:true}:v)},po,10,"100.00","2026-02-01",reviewed)).toThrow();
  });
});

describe("reviewed renumbered single historical liability transfer",()=>{
  const current="ABCD1234567",previous="WXYZ7654321";
  const original={...po,containerId:55,freightPaidBy:"supplier",freightParentAccountId:null};
  const corrected=()=>{
    const d=evidence();
    return {...d,parentMarkers:[],physical:[{id:55,companyId:20,containerNumber:current}],
      voucherRows:[{...d.voucherRows[0],description:"PO PO-01 "+current},
        {...d.voucherRows[1],voucherNumber:"IC-20-PO-01-SQLFIX-20260102",description:"PO PO-01 "+previous},
        {...voucher(5,20,"Journal","INTERCO-PO-01"),description:"PO PO-01 "+current}],
      entries:[line(20,3,8,null,"100","0"),line(20,3,null,7,"0","100"),
        line(10,4,11,null,"100","0"),line(10,4,null,7,"0","100"),
        line(20,5,null,7,"100","0"),line(20,5,10,null,"0","100")]};
  };
  const reviewed={voucherId:4,receivableAccountId:11,evidence:"Owner confirmed previous container number; exact journals reviewed",localCorrectionVoucherIds:[5],previousContainerNumber:previous};
  it("accepts the existing single reclassification and explicit previous number",()=>{
    expect(verifyLegacySubsidiaryPurchase(corrected(),original,10,"100.00","2026-02-01",reviewed)).toMatchObject({parentVoucherId:4,localCorrectionVoucherIds:[5],supplierCredit:"100.00",needsExplicitParentProof:false});
  });
  it("rejects an unconfirmed or conflicting prior identity, wrong correction legs, duplicated correction, or unlinked pair",()=>{
    const d=corrected();
    for(const proof of [{...reviewed,previousContainerNumber:undefined},{...reviewed,previousContainerNumber:"ZZZZ0000001"},{...reviewed,localCorrectionVoucherIds:[99]}])
      expect(()=>verifyLegacySubsidiaryPurchase(d,original,10,"100.00","2026-02-01",proof)).toThrow();
    expect(()=>verifyLegacySubsidiaryPurchase({...d,physical:[...d.physical,{id:56,companyId:20,containerNumber:previous}]},original,10,"100.00","2026-02-01",reviewed)).toThrow();
    expect(()=>verifyLegacySubsidiaryPurchase({...d,links:[]},original,10,"100.00","2026-02-01",reviewed)).toThrow();
    expect(()=>verifyLegacySubsidiaryPurchase({...d,entries:d.entries.map(e=>e.voucherId===5&&e.ledgerAccountId===10?{...e,creditAmount:"99.99"}:e)},original,10,"100.00","2026-02-01",reviewed)).toThrow();
    expect(()=>verifyLegacySubsidiaryPurchase({...d,voucherRows:[...d.voucherRows,{...d.voucherRows[2],id:6}],entries:[...d.entries,...d.entries.filter(e=>e.voucherId===5).map(e=>({...e,voucherId:6}))]},original,10,"100.00","2026-02-01",reviewed)).toThrow();
  });
});
