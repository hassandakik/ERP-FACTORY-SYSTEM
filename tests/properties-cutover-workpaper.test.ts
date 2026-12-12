import {describe,it,expect} from "vitest";
import {buildPropertiesCutoverWorkpaper} from "../server/services/intercompany/payment-core/propertiesCutoverWorkpaper";
const row=(id:number,kind:string,historicalBaseClosing:string)=>({id,kind,historicalBaseClosing});
const pair=(id:number,pairKind:string,leftLedgerAccountId:number,rightLedgerAccountId:number|null,rightSupplierId:number|null)=>({id,erpCompanyId:7,pairKind,leftCompanyId:13,leftLedgerAccountId,rightCompanyId:7,rightLedgerAccountId,rightSupplierId});
describe("exact cutover reporting workpaper",()=>{
 it("matches new resale and clearing independently and preserves the historical supplier/ledger ID namespace",()=>{
  const pairs=[pair(1,"resale",8,null,20),pair(2,"migration-clearing",9,20,null)];
  const after=[{companyId:13,ledger:[row(8,"ledger","100.01"),row(9,"ledger","-80.03")]},{companyId:7,ledger:[row(20,"supplier","-100.01"),row(20,"ledger","80.03")]}];
  const result=buildPropertiesCutoverWorkpaper(pairs,[],after);
  expect(result.matched).toBe("180.04");
  expect(result.allPairsMatched).toBe(true);
  expect(result.rows[1].manualReviewRequired).toBe(true);
  expect(result.postingAuthorized).toBe(false);
 });
 it("does not hide opposite historical residuals in a zero net difference",()=>{
  const pairs=[pair(1,"legacy-credit",8,10,null),pair(2,"resale",9,null,10)];
  const controls=[{companyId:13,ledger:[row(8,"ledger","10.00"),row(9,"ledger","30.00")]},{companyId:7,ledger:[row(10,"ledger","-5.00"),row(10,"supplier","-35.00")]}];
  const result=buildPropertiesCutoverWorkpaper(pairs,controls,controls);
  expect(result.netDifference).toBe("0.00");
  expect(result.unmatchedDebit).toBe("5.00");
  expect(result.unmatchedCredit).toBe("5.00");
  expect(result.allPairsMatched).toBe(false);
 });
 it("refuses a missing account, an unmatched new resale and a nonzero new parent pair",()=>{
  const pairs=[pair(1,"resale",8,null,20)];
  const controls=[{companyId:13,ledger:[row(8,"ledger","10.00")]},{companyId:7,ledger:[row(20,"supplier","-9.00")]}];
  expect(()=>buildPropertiesCutoverWorkpaper(pairs,[],controls)).toThrow("New unmatched resale");
  expect(()=>buildPropertiesCutoverWorkpaper(pairs,[],controls.slice(0,1))).toThrow("missing reporting account");
  expect(()=>buildPropertiesCutoverWorkpaper([pair(2,"new-credit",8,20,null)],[],[{companyId:13,ledger:[row(8,"ledger","10.00")]},{companyId:7,ledger:[row(20,"ledger","-10.00")]}])).toThrow("not zero");
 });
});
