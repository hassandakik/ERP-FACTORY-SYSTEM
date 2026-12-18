import test from "node:test";
import assert from "node:assert/strict";
import { shopPaymentState } from "../client/src/pages/properties/property-rental/components/shopPayment.ts";

test("ERP shops pay rent and cannot use a default CFA rate", () => {
  for (const rate of ["", "0", "-1", "1", "1.00", "NaN", "Infinity"]) {
    assert.deepEqual(shopPaymentState("erp-rental-shops", "CFA", rate), { outgoing: true, invalidRate: true });
  }
  for (const rate of ["570", "612", "623.25"]) {
    assert.equal(shopPaymentState("erp-rental-shops", "CFA", rate).invalidRate, false);
  }
  assert.equal(shopPaymentState("erp-rental-shops", "USD", "1").invalidRate, false);
});

test("warehouse and Properties receipts retain their existing validation", () => {
  for (const prefix of ["erp-rental-warehouses", "properties-rental-shops"]) {
    assert.deepEqual(shopPaymentState(prefix, "CFA", "1"), { outgoing: false, invalidRate: false });
  }
});
