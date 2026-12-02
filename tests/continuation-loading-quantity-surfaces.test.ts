/**
 * A continuation loading shows its remaining-only target on the invoices list.
 * The server side (verification reads the saved plan with the original prices,
 * the list reports per-article remaining quantities) is exercised in
 * tests/proforma-live-quantities.test.ts, and the verification page's empty-
 * loading banner in tests/ui/factory-pending-verify-zero-bales-banner.test.tsx.
 */
import { describe, expect, it } from "vitest";
import { getRemainingBales } from "../client/src/pages/factory/factoryinvoices/invoiceCalculations";

describe("continuation loading quantities across screens", () => {
  it("uses 179 instead of the original 273 for a new empty continuation", () => {
    expect(
      getRemainingBales({
        proformaExpectedBales: "179",
        totalQtyBales: 0,
        continuationRemainingBales: "179",
      })
    ).toBe(179);
    expect(
      getRemainingBales({
        proformaExpectedBales: "273",
        totalQtyBales: 0,
        continuationRemainingBales: "179",
      })
    ).toBe(179);
  });
});
