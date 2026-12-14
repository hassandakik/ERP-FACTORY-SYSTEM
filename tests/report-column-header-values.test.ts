/**
 * Column filters read one value per row and field. Container tracking reads
 * blank text, unreadable dates and non-positive freight or delays as no value;
 * stock movement reads missing amounts as zero and prices sales from what was
 * sold; a POS line shows its selling rate and value. Workbook text refuses the
 * characters Excel XML cannot store.
 */
import { describe, expect, it } from "vitest";
import { trackingColumnFields, trackingColumnValues } from "../shared/trackingColumnHeaders";
import { stockMovementMonthlyFields, stockMovementMonthlyValues } from "../shared/stockMovementMonthlyHeaders";
import { stockMovementDrillFields, stockMovementDrillValues } from "../shared/stockMovementDrillHeaders";
import { locationVoucherFields, locationVoucherValues } from "../shared/locationVoucherHeaders";
import { hasC0Control, hasXmlUnsafeCharacter } from "../shared/reportBuilder/textSafety";

const read = <F extends string, R>(
  fields: readonly F[],
  values: Record<F, (row: R) => string | null>,
  row: Record<string, unknown>
) => Object.fromEntries(fields.map((field) => [field, values[field](row as R)]));

describe("container tracking column values", () => {
  it("reads an empty row as no values and missing documents", () => {
    expect(read(trackingColumnFields, trackingColumnValues, {})).toEqual(
      Object.fromEntries(trackingColumnFields.map((field) => [field, field === "docs" ? "Missing" : null]))
    );
  });

  it("reads a tracked container's text, dates and positive amounts", () => {
    const row = {
      containerNumber: "MSKU1",
      supplierCode: "SUP",
      companyName: "Beira",
      shopName: "Shop 1",
      eta: "2026-12-01",
      grandTotal: "1500.5",
      poFreight: 300,
      numberPlate: "ABC 123",
      trackingLocation: "Border",
      borderDate: "2026-12-03",
      maxOffloadDate: "2026-12-09",
      daysDelayed: "2",
      docReceived: true,
      docsSentDate: "2026-11-30",
      transporter: "Acme",
      transportFee: 0,
      agent: "Agent K",
      dutyFee: "45",
      trackingDescription: "Seal checked",
      blDocs: "BL-9",
    };
    expect(read(trackingColumnFields, trackingColumnValues, row)).toMatchObject({
      container: "MSKU1",
      eta: "2026-12-01",
      cost: "1500.5",
      freight: "300",
      delayed: "2",
      docs: "Received",
      transportFee: "0",
      dutyFee: "45",
      blDocs: "BL-9",
    });
  });

  it("leaves unreadable dates, blank amounts and non-positive freight or delays out", () => {
    expect(
      read(trackingColumnFields, trackingColumnValues, {
        eta: "not a date",
        grandTotal: "  ",
        poFreight: 0,
        daysDelayed: -3,
        dutyFee: "abc",
      })
    ).toMatchObject({ eta: null, cost: null, freight: null, delayed: null, dutyFee: null });
  });
});

describe("stock movement and location voucher column values", () => {
  it("reads missing monthly amounts as zero and prices outward from sold value", () => {
    const empty = read(stockMovementMonthlyFields, stockMovementMonthlyValues, {});
    expect(empty).toMatchObject({ month: null, openingQty: "0", outwardQty: "0", outwardRate: "0", closingValue: "0" });
    expect(
      read(stockMovementMonthlyFields, stockMovementMonthlyValues, {
        monthName: "January",
        soldQty: 4,
        soldValue: 10,
        outwardQty: 9,
        outwardValue: 99,
      })
    ).toMatchObject({ month: "January", outwardQty: "4", outwardRate: "2.5", outwardValue: "10" });
    expect(
      read(stockMovementMonthlyFields, stockMovementMonthlyValues, { outwardQty: 2, outwardValue: 7 })
    ).toMatchObject({ outwardQty: "2", outwardRate: "3.5", outwardValue: "7" });
  });

  it("reads drill-down rows, zeroing outward price on a no-value sale", () => {
    expect(read(stockMovementDrillFields, stockMovementDrillValues, {} as never)).toMatchObject({
      date: null,
      particulars: "",
      type: "",
      inwardQty: "0",
      outwardRate: "0",
    });
    const row = {
      date: "2026-12-01T10:00:00Z",
      particulars: "Sale",
      vchType: "Sales",
      outwardQty: 3,
      outwardRate: 5,
      outwardValue: 15,
      saleValue: 0,
    };
    expect(read(stockMovementDrillFields, stockMovementDrillValues, row as never)).toMatchObject({
      date: "2026-12-01",
      particulars: "Sale",
      type: "Sales",
      outwardQty: "3",
      outwardRate: "0",
      outwardValue: "0",
    });
    expect(read(stockMovementDrillFields, stockMovementDrillValues, { ...row, saleValue: 15 } as never)).toMatchObject({
      outwardRate: "5",
      outwardValue: "15",
    });
  });

  it("shows a POS line's selling rate and value, and reads blanks as no text or zero", () => {
    const base = {
      date: "2026-12-01T09:00:00Z",
      particulars: "POS",
      vchType: "Sales",
      outwardRate: 2,
      outwardValue: 4,
    };
    expect(
      read(locationVoucherFields, locationVoucherValues, {
        ...base,
        isPOS: true,
        posSellingRate: 3,
        posSellingValue: 6,
      } as never)
    ).toMatchObject({ date: "2026-12-01", outwardRate: "3", outwardValue: "6" });
    expect(
      read(locationVoucherFields, locationVoucherValues, { ...base, isPOS: true, posSellingRate: 0 } as never)
    ).toMatchObject({ outwardRate: "2", outwardValue: "4" });
    expect(read(locationVoucherFields, locationVoucherValues, {} as never)).toMatchObject({
      date: null,
      particulars: null,
      type: null,
      inwardQty: "0",
      outwardRate: "0",
    });
  });
});

describe("workbook text safety", () => {
  it("finds C0 control characters", () => {
    expect(hasC0Control("plain text")).toBe(false);
    expect(hasC0Control("tab\there")).toBe(true);
  });

  it("allows tab, line breaks and surrogate pairs but refuses other characters Excel XML cannot store", () => {
    expect(hasXmlUnsafeCharacter("tab\t line\n return\r emoji \u{1F600}")).toBe(false);
    expect(hasXmlUnsafeCharacter("bell\u0007")).toBe(true);
    expect(hasXmlUnsafeCharacter("￾")).toBe(true);
    expect(hasXmlUnsafeCharacter("￿")).toBe(true);
    expect(hasXmlUnsafeCharacter("lone high \uD83D")).toBe(true);
    expect(hasXmlUnsafeCharacter("\uD83D then text")).toBe(true);
    expect(hasXmlUnsafeCharacter("lone low \uDE00")).toBe(true);
  });
});
