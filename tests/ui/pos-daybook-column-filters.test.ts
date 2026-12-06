import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";
import { posDaybookKinds, posDaybookValues, readCompletePosDaybook } from "@/pages/pos/posdaybook/daybookHeaders";
import type { Voucher } from "@/pages/pos/posdaybook/types";

function row(id: number, over: Partial<Voucher> = {}): Voucher {
  return {
    id,
    voucherNumber: `P-${id}`,
    voucherType: "Sales",
    voucherDate: "2026-12-06",
    description: null,
    totalAmount: "10.25",
    locationId: 1,
    locationName: "North",
    ...over,
  } as Voucher;
}
describe("POS Daybook Excel-style column filters", () => {
  it("finds a receipt beyond the first 100 rows and leaves the original source intact", () => {
    const vouchers = Array.from({ length: 515 }, (_, i) => row(i + 1));
    const picked = applyLoadedColumnHeaders(
      vouchers,
      { filters: {}, conditions: { receipt: { operator: "equals", value: "p-515" } } },
      posDaybookValues,
      posDaybookKinds
    );
    expect(picked).toEqual([vouchers[514]]);
    expect(vouchers).toHaveLength(515);
  });
  it("groups transfer variants under the displayed type and uses the location fallback", () => {
    const rows = [
      row(1),
      row(2, { voucherType: "Stock Transfer", locationId: 6, locationName: undefined }),
      row(3, { voucherType: "StockTransfer" }),
      row(4, { voucherType: "Transfer" }),
    ];
    expect(
      loadedColumnFacet<Voucher, keyof typeof posDaybookValues>(
        rows,
        { filters: {} },
        posDaybookValues,
        "kind",
        posDaybookKinds
      )
    ).toEqual(["Sale", "Transfer"]);
    expect(
      loadedColumnFacet<Voucher, keyof typeof posDaybookValues>(
        rows,
        { filters: { kind: { mode: "include", values: ["Transfer"] } } },
        posDaybookValues,
        "location",
        posDaybookKinds
      )
    ).toEqual(["Location 6", "North"]);
  });
  it("refuses a page-shaped response rather than filtering a partial history", () => {
    expect(() => readCompletePosDaybook({ data: [row(1)], total: 515 })).toThrow("complete POS daybook period");
    expect(readCompletePosDaybook([])).toEqual([]);
  });
});
