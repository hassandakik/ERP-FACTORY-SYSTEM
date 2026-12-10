import {describe,expect,it} from "vitest";
import {addLinkedLocalChargesToReceipt,normalizeLinkedLocalCharges} from "../server/services/intercompany/receipt/linkedReceiptLocalCharges";
import {receiptFingerprint,type ReceiveIntercompanyTradeInput} from "../server/services/intercompany/loadReceivableLinkedTrade";

const charges=[{kind:"duties" as const,description:"Duties",amount:"8500",creditAccountId:40},{kind:"transport" as const,description:"Transport fees",amount:"11500",creditAccountId:26}];
describe("Linked local offload charges",()=>{
  it("adds only new local charges, by bale, without modifying the confirmed resale",()=>{
    const base=[{stockItemId:1,quantity:"1.000",value:"100.00"},{stockItemId:2,quantity:"2.000",value:"200.00"}];
    expect(addLinkedLocalChargesToReceipt(base,"20.00")).toEqual([{...base[0],value:"106.67"},{...base[1],value:"213.33"}]);
    expect(base[0].value).toBe("100.00");
    const demo=[{stockItemId:1,quantity:"647.000",value:"60920.86"}];
    expect(addLinkedLocalChargesToReceipt(demo,"20000.00")[0].value).toBe("80920.86");
    expect(addLinkedLocalChargesToReceipt(base,"0.00")).toEqual(base);
  });
  it("rejects negative amounts, invalid account IDs and duplicated charge roles",()=>{
    expect(normalizeLinkedLocalCharges(charges).map(c=>c.amount)).toEqual(["8500.00","11500.00"]);
    for(const amount of ["-1","0","1.001","NaN","1e3"])expect(()=>normalizeLinkedLocalCharges([{...charges[0],amount}])).toThrow();
    expect(()=>normalizeLinkedLocalCharges([{...charges[0],creditAccountId:0}])).toThrow();
    expect(()=>normalizeLinkedLocalCharges([charges[0],charges[0]])).toThrow();
  });
  it("binds the exact charge accounts and amounts to the receipt key",()=>{
    const request:ReceiveIntercompanyTradeInput={tradeId:213,expectedVersion:1,requestKey:"demo-receipt-213",postingDate:"2026-12-08",locationId:1,inventoryAccountId:3711,arrivalEvidence:"Reviewed delivery note",reason:"Confirmed arrival",confirmPhysicalArrival:true,confirmNoAdditionalUnpostedCharges:true};
    expect(receiptFingerprint(request)).toBe(receiptFingerprint({...request,localCharges:[]}));
    const fingerprint=receiptFingerprint({...request,localCharges:charges});
    expect(fingerprint).not.toBe(receiptFingerprint(request));
    expect(fingerprint).not.toBe(receiptFingerprint({...request,localCharges:[{...charges[0],amount:"8501"},charges[1]]}));
    expect(fingerprint).not.toBe(receiptFingerprint({...request,localCharges:[{...charges[0],creditAccountId:41},charges[1]]}));
    expect(fingerprint).toBe(receiptFingerprint({...request,localCharges:normalizeLinkedLocalCharges(charges)}));
  });
});
