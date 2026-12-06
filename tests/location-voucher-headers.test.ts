import { describe, expect, it } from "vitest";
import { locationVoucherContract, locationVoucherFields, locationVoucherValues } from "@shared/locationVoucherHeaders";

describe("location voucher header contract", () => {
  it("accepts the displayed ledger fields and rejects unknown balance fields", () => {
    expect(locationVoucherFields).toHaveLength(12);
    expect(
      locationVoucherContract.parse(
        JSON.stringify({
          filters: { type: { mode: "include", values: ["POS"] } },
          conditions: { closingQty: { operator: "lte", value: "0" } },
          sort: { field: "date", direction: "desc" },
        })
      )
    ).not.toBeNull();
    expect(
      locationVoucherContract.parse(
        JSON.stringify({ filters: {}, sort: { field: "recomputedBalance", direction: "desc" } })
      )
    ).toBeNull();
  });

  it("uses the exact POS selling projection displayed by the ledger", () => {
    const row = {
      date: "2026-11-09T08:00:00Z",
      particulars: "POS SALE-30",
      vchType: "POS",
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: 3,
      outwardRate: 4.35,
      outwardValue: 13.05,
      closingQty: 20,
      closingRate: 4.35,
      closingValue: 86.95,
      isPOS: true,
      posSellingRate: 9,
      posSellingValue: 27,
    };
    expect(locationVoucherValues.date(row)).toBe("2026-11-09");
    expect(locationVoucherValues.outwardRate(row)).toBe("9");
    expect(locationVoucherValues.outwardValue(row)).toBe("27");
    expect(locationVoucherValues.closingQty(row)).toBe("20");
  });
});
