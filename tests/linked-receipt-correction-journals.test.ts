import {describe,expect,it} from "vitest";
import {verifyLinkedReceiptCorrectionJournals} from "../server/services/intercompany/verifyLinkedReceiptCorrectionJournals";
const line = (ledgerAccountId:number,code:string,accountType:string,debit:string,credit:string) => ({
  ledgerAccountId,code,accountType,debit,credit,companyId:2,active:true,ledgerOnly:true,
});
const journal = (id:number,total:string,lines:ReturnType<typeof line>[])=>({
  id,total,lines,companyId:2,date:"2026-12-09",available:true,sourceModule:"INTERCOMPANY_CONTAINER",
  type:"Journal",currency:"USD",
});
const req = {
  companyId:2,date:"2026-12-09",basis:"git" as const,landedCost:"100.00",inventoryAccountId:10,gitAccountId:11,
  receiptVoucherId:7,localVoucherId:8,localVoucherIds:[8],localSplit:false,localChargeTotal:"20.00",
  charges:[{kind:"transport",amount:"20.00",creditAccountId:22}],
  receipt:journal(7,"100.00",[line(10,"INVENTORY","Asset","100.00","0.00"),line(11,"GOODS_IN_TRANSIT","Asset","0.00","100.00")]),
  local:[journal(8,"20.00",[line(10,"INVENTORY","Asset","20.00","0.00"),line(22,"CARRIER","Loans","0.00","20.00")])],
};
const payment=(id:number,total:string,lines:ReturnType<typeof line>[])=>({...journal(id,total,lines),type:"Payment"});
describe("linked receipt journal correction targets",()=>{
  it("preserves exact original inventory, GIT and local charges accounts",()=>{
    expect(verifyLinkedReceiptCorrectionJournals(req).map(j=>j.id)).toEqual([7,8]);
  });
  it("never introduces a GIT posting on a historical periodic receipt",()=>{
    const cases={...req,basis:"historical-periodic" as const,receipt:null,receiptVoucherId:null,
      local:[journal(8,"20.00",[line(23,"TRANSPORT","Expense","20.00","0.00"),req.local[0].lines[1]])]};
    expect(verifyLinkedReceiptCorrectionJournals(cases).map(x=>x.id)).toEqual([8]);
    expect(()=>verifyLinkedReceiptCorrectionJournals({...cases,receipt:req.receipt})).toThrow();
  });
  it("rejects real cash, wrong account, later reversal and other-company entries",()=>{
    for (const change of [{accountType:"Cash"},{ledgerAccountId:24},{companyId:3},{ledgerOnly:false}]){
      expect(()=>verifyLinkedReceiptCorrectionJournals({...req,local:[{...req.local[0],lines:[req.local[0].lines[0],{...req.local[0].lines[1],...change}]}]})).toThrow();
    }
    expect(()=>verifyLinkedReceiptCorrectionJournals({...req,local:[{...req.local[0],available:false}]})).toThrow();
  });
  it("verifies one Payment per local charge by position",()=>{
    const split={...req,localChargeTotal:"30.00",localVoucherIds:[8,9],localSplit:true,
      charges:[{kind:"duties",amount:"10.00",creditAccountId:22},{kind:"transport",amount:"20.00",creditAccountId:22}],
      local:[payment(8,"10.00",[line(10,"INVENTORY","Asset","10.00","0.00"),line(22,"CARRIER","Loans","0.00","10.00")]),
        payment(9,"20.00",[line(10,"INVENTORY","Asset","20.00","0.00"),line(22,"CARRIER","Loans","0.00","20.00")])]};
    expect(verifyLinkedReceiptCorrectionJournals(split).map(j=>j.id)).toEqual([7,8,9]);
    expect(()=>verifyLinkedReceiptCorrectionJournals({...split,local:[split.local[1],split.local[0]]})).toThrow();
    expect(()=>verifyLinkedReceiptCorrectionJournals({...split,local:[{...split.local[0],type:"Journal"},split.local[1]]})).toThrow();
  });
});
