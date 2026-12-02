/**
 * The shared Retail sale filter parser used by both live search and the
 * complete-history CSV export. That both routes really apply it alike is
 * exercised over HTTP in tests/retail-sale-search-export-parity.test.ts.
 */
import { describe, expect, it } from "vitest";
import {
  normalizeRetailReceiptNumber,
  parseRetailSaleSearchDate,
  retailSaleFilterSchema,
  retailSaleSearchSchema,
} from "../server/routes/pos/retailSaleSearchParsing";
import { toCsv } from "../server/services/retail/retailVariantReports";

describe("Retail search/export backend consolidation", () => {
  it.each([
    ["123", 123],
    ["#123", 123],
    ["R-000123", 123],
    ["r000123", 123],
    ["000123", 123],
    ["", null],
    ["abc", null],
    ["0000", null],
    ["123.5", null],
    ["9999999999999", null],
    ["2147483648", null],
    ["-17", null],
  ])("parses receipt %s consistently", (input, expected) => {
    expect(normalizeRetailReceiptNumber(input)).toBe(expected);
  });

  it("preserves UTC day bounds for both search and export", () => {
    expect(parseRetailSaleSearchDate("2026-11-23", false)?.toISOString()).toBe("2026-11-23T00:00:00.000Z");
    expect(parseRetailSaleSearchDate("2026-11-23", true)?.toISOString()).toBe("2026-11-23T23:59:59.999Z");
    expect(parseRetailSaleSearchDate("invalid", true)).toBeNull();
    expect(parseRetailSaleSearchDate(undefined, true)).toBeNull();
    expect(parseRetailSaleSearchDate("2026-11-23T12:00:00Z", true)?.toISOString()).toBe("2026-11-23T12:00:00.000Z");
  });

  it("keeps one filter contract but accepts a cap only in live search", () => {
    const shared = {
      receipt: "#123",
      customerId: "2",
      barcode: "0123456789",
      search: "shirt",
      dateFrom: "2026-11-01",
      dateTo: "2026-11-23",
      locationId: "4",
    };
    expect(retailSaleFilterSchema.parse(shared)).toMatchObject({
      receipt: "#123",
      customerId: 2,
      locationId: 4,
    });
    expect(retailSaleSearchSchema.parse({ ...shared, limit: "50" }).limit).toBe(50);
    expect(() => retailSaleSearchSchema.parse({ ...shared, limit: "101" })).toThrow();
    expect(retailSaleFilterSchema.parse({ ...shared, limit: "101" })).not.toHaveProperty("limit");
  });

  it("keeps dangerous spreadsheet formulas as text in the export CSV", () => {
    const csv = toCsv([{ customer: '=HYPERLINK("bad")' }], [{ key: "customer", label: "Customer" }]);
    expect(csv).toContain("'=HYPERLINK");
  });
});
