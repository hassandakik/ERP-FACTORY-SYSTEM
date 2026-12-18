import test from "node:test";
import assert from "node:assert/strict";
import { shopPaymentState } from "../client/src/pages/properties/property-rental/components/shopPayment.ts";

test("ERP shop payments explain recorded rates for foreign rent only", () => {
  assert.deepEqual(shopPaymentState("erp-rental-shops", "CFA"), { outgoing: true, usesRecordedRate: true });
  assert.deepEqual(shopPaymentState("erp-rental-shops", "USD"), { outgoing: true, usesRecordedRate: false });
});

test("warehouse and Properties receipts retain their existing controls", () => {
  for (const prefix of ["erp-rental-warehouses", "properties-rental-shops"]) {
    assert.deepEqual(shopPaymentState(prefix, "CFA"), { outgoing: false, usesRecordedRate: false });
  }
});
