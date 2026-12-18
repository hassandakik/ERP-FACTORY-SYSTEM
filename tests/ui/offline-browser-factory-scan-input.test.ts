// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assertBrowserTransactionInput } from "../../shared/browserTransactionInput";
const kind="factory.request.v1";
const daily={scanType:"daily",companyId:7,businessDate:"2026-12-10",baleId:12,referenceNumber:"ABC123"};
const dispatch={scanType:"dispatch",companyId:7,businessDate:"2026-12-10",batchId:9,rideId:10,referenceNumber:"ABC123",dispatchFingerprint:"a".repeat(64)};
describe("browser Factory scan boundary",()=>{
  it.each([daily,dispatch])("accepts explicit scan %o",input=>expect(()=>assertBrowserTransactionInput(kind,input,7)).not.toThrow());
  it.each([{...daily,companyId:8},{...daily,method:"DELETE"},{...daily,path:"/api/factory/payroll"},
    {...daily,writes:[]},{...daily,baleId:1e9},{...daily,scanType:"other"},{...dispatch,dispatchFingerprint:"bad"},
    {...dispatch,override:"yes"},{...dispatch,referenceNumber:" ABC123"}])("rejects %o",input=>
      expect(()=>assertBrowserTransactionInput(kind,input,7)).toThrow());
});
