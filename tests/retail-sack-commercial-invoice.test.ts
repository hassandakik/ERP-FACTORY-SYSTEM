import { describe, expect, it } from "vitest";
import { parseSackCommercialInvoice } from "../client/src/pages/retail/retailSackCommercialInvoice";

function invoiceRows(): unknown[][] {
  return [
    ["Commercial Invoice"],
    ["", "", "", "", "", "", "Invoice No.", "", "TEST-100"],
    ["", "", "", "", "", "", "Date", "", "2026-01-01"],
    ["", "", "", "", "", "", "Status", "", "FINALIZED"],
    ["#", "Article Code", "Product", "Category", "Qty", "Wt/Bale", "Total Wt", "Price/Bale", "Total"],
    [1, "ART1", "Example A", "Category A", 2, 20, 40, 50, 100],
    [2, "ART2", "Example B", "Category A", 1, 20, 20, 60, 60],
    ["", "", "SUB-TOTAL CATEGORY A", "", 3, "", 60, "", 160],
    ["", "", "Totals", "", 3, "", 60, "", 160],
    ["", "", "", "", "", "", "", "Subtotal", 160],
    ["", "", "", "", "", "", "", "DUTIES + TRANSPORT", 18],
    ["", "", "", "", "", "", "", "Grand Total", 178],
  ];
}

describe("retail sack commercial invoice", () => {
  it("reconciles goods, fees and the full cost without treating bales as retail pieces", () => {
    const invoice = parseSackCommercialInvoice(invoiceRows());
    expect(invoice).toMatchObject({
      reference: "TEST-100",
      date: "2026-01-01",
      quantity: 3,
      subtotal: 160,
      charges: 18,
      total: 178,
    });
    expect(invoice.lines.map((line) => line.quantity)).toEqual([2, 1]);
  });

  it.each([
    [3, 8, "DRAFT"],
    [5, 8, 101],
    [8, 4, 4],
    [11, 8, 177],
  ])("refuses inconsistent or unfinalized invoices at row %i", (row, col, value) => {
    const rows = invoiceRows();
    rows[Number(row)][Number(col)] = value;
    expect(() => parseSackCommercialInvoice(rows)).toThrow();
  });

  it("refuses a missing grand total instead of dropping charges", () => {
    expect(() => parseSackCommercialInvoice(invoiceRows().slice(0, -1))).toThrow(/grand total/i);
  });
});
