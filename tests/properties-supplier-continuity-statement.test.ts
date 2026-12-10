import {describe,it,expect} from "vitest";
import {buildSupplierContinuityStatement} from "../server/services/intercompany/read-centralized-supplier-history/supplierContinuityStatement";
const line=(entryId:number,voucherId:number,companyId:number,bookedDate:string,voucherType:string,debit:string,credit:string)=>({entryId,voucherId,companyId,bookedDate,voucherNumber:"V"+voucherId,voucherType,description:null,narration:null,debit,credit,baseDebit:null,baseCredit:null});
const old={sourceSupplierId:1,cutoverDate:"2026-12-07",opening:"-30.00",originalClosing:"-100.00",targetVoucherId:20,rows:[{...line(1,1,10,"2026-01-01","Purchase","0","70"),countsInHistoricalBalance:true}]};
const bridge=line(2,20,30,"2026-12-07","Journal","0","100");
const payment=line(3,21,30,"2026-12-08","Payment","20","0");
const input={asOf:"2026-12-08",propertiesCompanyId:30,targetSupplierId:5,targetOpening:"-10.00",targetClosing:"-90.00",archives:[old],targetRows:[bridge,payment]};
describe("centralized supplier statement continuity",()=>{
 it("replaces the opening transfer with original history and conserves the actual closing",()=>{
  const s=buildSupplierContinuityStatement(input);
  expect(s).toMatchObject({opening:"-40.00",combinedClosing:"-90.00",liveTargetClosing:"-90.00",difference:"0.00"});
  expect(s.rows.map(r=>r.entryId)).toEqual([1,3]);
  expect(s.bridgeRows).toEqual([{sourceSupplierId:1,voucherId:20,entryId:2,signedAmount:"-100.00"}]);
 });
 it("holds mismatched, duplicated, missing or future bridge evidence",()=>{
  expect(()=>buildSupplierContinuityStatement({...input,targetRows:[payment]})).toThrow();
  expect(()=>buildSupplierContinuityStatement({...input,targetRows:[bridge,bridge,payment]})).toThrow();
  expect(()=>buildSupplierContinuityStatement({...input,targetRows:[{...bridge,credit:"99.99"},payment]})).toThrow();
  expect(()=>buildSupplierContinuityStatement({...input,targetClosing:"-91"})).toThrow();
  expect(()=>buildSupplierContinuityStatement({...input,asOf:"2026-12-06"})).toThrow();
 });
 it("supports a settled archive without a journal and preserves deleted/reference-only history outside the running view",()=>{
  const zero={...old,sourceSupplierId:2,opening:"0",originalClosing:"0",targetVoucherId:null,rows:[{...line(4,4,10,"2026-01-01","Purchase","0","90"),countsInHistoricalBalance:false}]};
  expect(buildSupplierContinuityStatement({...input,archives:[old,zero]}).combinedClosing).toBe("-90.00");
 });
});