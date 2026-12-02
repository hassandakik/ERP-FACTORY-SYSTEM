import { describe, expect, it } from "vitest";
import { daybookComparisonOrderId } from "../client/src/pages/factory/daybook/daybookComparisonOrder";

describe("Factory Daybook price comparison source", () => {
  it.each(["LOADING_CREATED", "INVOICE"])("links %s to its customer order", (txType) => {
    expect(daybookComparisonOrderId({ txType, referenceTable: "customer_orders", referenceId: 64 })).toBe(64);
  });
  it("does not treat vouchers or unrelated entries as orders", () => {
    expect(daybookComparisonOrderId({ txType: "INVOICE", referenceTable: "vouchers", referenceId: 64 })).toBeNull();
    expect(daybookComparisonOrderId({ txType: "PAYMENT", referenceTable: "customer_orders", referenceId: 64 })).toBeNull();
  });
  it.each([null, 0, -1, 1.5])("rejects invalid reference %s", (referenceId) => {
    expect(daybookComparisonOrderId({ txType: "INVOICE", referenceTable: "customer_orders", referenceId })).toBeNull();
  });
});
