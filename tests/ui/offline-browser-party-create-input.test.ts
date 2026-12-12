// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assertBrowserTransactionInput } from "../../shared/browserTransactionInput";
describe("ordinary browser party creates",()=>{
  for(const kind of ["customer.create.v1","supplier.create.v1"]){
    it(kind+" accepts zero-opening master data",()=>{
      expect(()=>assertBrowserTransactionInput(kind,{companyId:7,legalName:"New Party",phone:"",openingBalance:"0",active:true},7)).not.toThrow();
    });
    it(kind+" refuses wrong scope, financial balances or record IDs",()=>{
      for(const extra of [{companyId:8},{openingBalance:"1"},{id:9},{deletedAt:"2026-12-10"},{ledgerAccountId:4},{stockGroupId:3}]){
        expect(()=>assertBrowserTransactionInput(kind,{companyId:7,legalName:"New Party",...extra},7)).toThrow();
      }
    });
  }
});
