import { describe, expect, it } from "vitest";
import {
  buildSackInvoiceBatch,
  parseSackCommercialInvoice,
  validSackInvoiceBatch,
} from "../client/src/pages/retail/retailSackCommercialInvoice";
import { allocateSackInvoiceCents } from "../shared/retailSackInvoiceAllocation";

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

describe("individual physical sacks", () => {
  it("expands each quantity into its own barcode, name and landed cost", () => {
    const batch = buildSackInvoiceBatch(parseSackCommercialInvoice(invoiceRows()));
    expect(batch.sacks.map((sack) => sack.sackReference)).toEqual(["TEST-100-001", "TEST-100-002", "TEST-100-003"]);
    expect(batch.sacks.map((sack) => sack.articleCode)).toEqual(["ART1", "ART1", "ART2"]);
    expect(batch.sacks.map((sack) => sack.allocatedCents)).toEqual([5600, 5600, 6600]);
    expect(validSackInvoiceBatch(batch)).toBe(true);
    batch.sacks[1].sackReference = " test-100-001 ";
    expect(validSackInvoiceBatch(batch)).toBe(false);
  });

  it("allocates 23 sacks at 96 USD each for a 2070 USD invoice plus 138 USD charges", () => {
    const costs = allocateSackInvoiceCents(Array(23).fill(9000), 13800);
    expect(costs).toEqual(Array(23).fill(9600));
    expect(costs.reduce((sum, amount) => sum + amount, 0)).toBe(220800);
  });

  it("adds the same charge to every physical sack regardless of cost", () => {
    expect(allocateSackInvoiceCents([7000, 9000, 5000], 1800)).toEqual([7600, 9600, 5600]);
    expect(() => allocateSackInvoiceCents([0, 100], -50)).toThrow();
  });

  it("preserves every cent, including discounts and zero-value goods", () => {
    expect(allocateSackInvoiceCents([100, 100, 100], 1)).toEqual([100, 101, 100]);
    expect(allocateSackInvoiceCents([0, 0, 0], 5)).toEqual([2, 1, 2]);
    expect(allocateSackInvoiceCents([100, 200], -150)).toEqual([25, 125]);
    expect(() => allocateSackInvoiceCents([100], -101)).toThrow();
    expect(() => allocateSackInvoiceCents(Array(251).fill(1), 0)).toThrow();
  });
});
