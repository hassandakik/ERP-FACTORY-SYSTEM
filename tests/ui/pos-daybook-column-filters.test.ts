import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";
import {
  posDaybookKinds,
  posDaybookLabels,
  posDaybookNotes,
  posDaybookTime,
  posDaybookUsdAmount,
  posDaybookValues,
  posDaybookZmwAmount,
  readCompletePosDaybook,
} from "@/pages/pos/posdaybook/daybookHeaders";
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
  it("sorts visible local times chronologically, across days and month boundaries", () => {
    const dec = row(1, { createdAt: new Date(2026, 11, 31, 23, 15).toISOString() });
    const jan = row(2, { createdAt: new Date(2027, 0, 1, 0, 40).toISOString() });
    const invalid = row(3, { createdAt: "not-a-date" });
    expect(posDaybookTime(dec)).toBe("2026-12-31 23:15");
    expect(posDaybookTime(jan)).toBe("2027-01-01 00:40");
    expect(posDaybookTime(invalid)).toBeNull();
    expect(
      applyLoadedColumnHeaders<Voucher, keyof typeof posDaybookValues>(
        [invalid, jan, dec],
        { filters: {}, sort: { field: "time", direction: "asc" } },
        posDaybookValues,
        posDaybookKinds
      )
    ).toEqual([dec, jan, invalid]);
  });
  it("matches full notes on a late row and treats blank notes as blank", () => {
    const vouchers = Array.from({ length: 515 }, (_, i) => row(i + 1));
    const late = row(516, { description: "  Paid by\n card [REF]  " });
    const blank = row(517, { description: " \t " });
    expect(posDaybookNotes(late)).toBe("Paid by card [REF]");
    expect(posDaybookNotes(blank)).toBeNull();
    expect(
      applyLoadedColumnHeaders<Voucher, keyof typeof posDaybookValues>(
        [...vouchers, late, blank],
        { filters: {}, conditions: { notes: { operator: "contains", value: "card [REF]" } } },
        posDaybookValues,
        posDaybookKinds
      )
    ).toEqual([late]);
  });
  it("refuses a page-shaped response rather than filtering a partial history", () => {
    expect(() => readCompletePosDaybook({ data: [row(1)], total: 515 })).toThrow("complete POS daybook period");
    expect(readCompletePosDaybook([])).toEqual([]);
  });
  it("keeps USD and locked native Kwacha amounts in separate numeric rules and leaves transfers blank", () => {
    const usd = row(1, { currency: "USD", totalAmount: "12.50" });
    const zmw = row(2, { currency: "ZMW", totalAmount: "10", exchangeRate: "25", nativeZmwTotal: "250" });
    const transfer = row(3, { voucherType: "Stock Transfer", currency: "USD", totalAmount: "99" });
    const legacy = row(4, { currency: undefined, totalAmount: "12.50" });
    expect(posDaybookUsdAmount(usd)).toBe("12.5");
    expect(posDaybookZmwAmount(zmw)).toBe("250");
    expect(posDaybookLabels.amountUsd).toBe("Posted Amount (USD)");
    expect(posDaybookLabels.amountZmw).toBe("Posted Amount (ZMW)");
    expect(posDaybookUsdAmount(transfer)).toBeNull();
    expect(posDaybookUsdAmount(legacy)).toBeNull();
    const rows = [usd, zmw, transfer, legacy];
    expect(
      applyLoadedColumnHeaders(
        rows,
        { filters: {}, conditions: { amountUsd: { operator: "gte", value: "12" } } },
        posDaybookValues,
        posDaybookKinds
      )
    ).toEqual([usd]);
    expect(
      applyLoadedColumnHeaders(
        rows,
        { filters: {}, conditions: { amountZmw: { operator: "equals", value: "250" } } },
        posDaybookValues,
        posDaybookKinds
      )
    ).toEqual([zmw]);
  });
});
