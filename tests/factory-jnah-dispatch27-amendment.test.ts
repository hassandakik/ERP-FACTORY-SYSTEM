import { it, expect } from "vitest";
import { amendJnahSource, jnah27 } from "../server/services/factory/jnahDispatch27PriceAmendment";

const fixture = () => ({
  companyId: 12, orderId: 259, dispatchId: 27, customerId: 41,
  closureHistoryId: "14", closureRevision: 1, manifestFingerprint: jnah27.manifest,
  sourceFingerprint: jnah27.originalSource, goodsSubtotal: "3568.00", totalWeightKg: "2255.000", baleCount: 77,
  bales: [...jnah27.prices.map((x, i) => ({
    scanId: String(i+1), baleId: x.id, baleReference: x.ref, articleCode: x.code, productName: "test",
    weightKg: "40.000", priceUsed: "0.00", priceSource: "ORDER_BALE_PRICE_USED" as const,
    pricingMode: "per_bale" as const, unitPrice: "0.000000", lineTotal: "0.00",
  })), ...Array.from({length:71},(_,i)=>({
    scanId:String(100+i), baleId:100+i, baleReference:"REF"+(100+i), articleCode:"OTHER",
    productName:"Other", weightKg:"20.000", priceUsed:i===0?"68.00":"50.00",
    priceSource:"ORDER_BALE_PRICE_USED" as const, pricingMode:"per_bale" as const,
    unitPrice:i===0?"68.000000":"50.000000", lineTotal:i===0?"68.00":"50.00",
  }))],
});

it("amends exactly six $0 bales for $520 without mutating original evidence", () => {
  const old = fixture();
  const adjusted = amendJnahSource(old);
  expect(adjusted.goodsSubtotal).toBe("4088.00");
  expect(adjusted.sourceFingerprint).not.toBe(old.sourceFingerprint);
  expect(adjusted.bales.slice(6)).toEqual(old.bales.slice(6));
  expect(adjusted.bales.slice(0,6).map(x=>x.lineTotal)).toEqual(jnah27.prices.map(x=>x.price));
  expect(old.bales.slice(0,6).every(x=>x.lineTotal==="0.00")).toBe(true);
  expect(amendJnahSource(old)).toEqual(adjusted);
  expect(()=>amendJnahSource(adjusted)).toThrow();
});
it("refuses sibling trip, stale evidence, or mismatching bale identity", () => {
  const old = fixture();
  expect(()=>amendJnahSource({...old,dispatchId:26})).toThrow();
  expect(()=>amendJnahSource({...old,sourceFingerprint:"different"})).toThrow();
  old.bales[0].baleReference = "wrong";
  expect(()=>amendJnahSource(old)).toThrow();
});
