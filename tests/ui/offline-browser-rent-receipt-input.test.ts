// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assertBrowserTransactionInput, BROWSER_RENT_RECEIPT_KIND } from "../../shared/browserTransactionInput";
const input={companyId:13,contractId:6,unitId:1,cashAccountId:2,paymentDate:"2026-12-10",currency:"USD",amount:"800.00",notes:"",
 contractFingerprint:"a".repeat(64),clientRequestId:"123e4567-e89b-42d3-a456-426614174000"};
describe("browser Properties rent receipt",()=>{
 it("accepts strict receipt data",()=>expect(()=>assertBrowserTransactionInput(BROWSER_RENT_RECEIPT_KIND,input,13)).not.toThrow());
 it.each([{companyId:14},{amount:"0"},{amount:"1.001"},{currency:"ZMW"},{contractFingerprint:"bad"},{clientRequestId:"invalid"},{scheduleFuturePayment:true},{isSharedPayment:true},{contractId:1e9}])("rejects unsupported receipt %o",extra=>
   expect(()=>assertBrowserTransactionInput(BROWSER_RENT_RECEIPT_KIND,{...input,...extra},13)).toThrow());
});
