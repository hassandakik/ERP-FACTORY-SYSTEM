import { describe, expect, it } from "vitest";
import {
  compareDocument,
  numberOrNull,
  proformaLine,
} from "../../../client/src/pages/factory/document-price-comparison/factoryDocumentPriceComparison";

const line = (articleCode: string, quantity: number | null, documentAmount: number | null) => ({
  articleCode,
  name: articleCode,
  quantity,
  documentAmount,
});

describe("document price comparison model", () => {
  it("reads only finite, non-negative numbers and treats blank text as missing", () => {
    expect(numberOrNull("   ")).toBeNull();
    expect(numberOrNull("-1")).toBeNull();
    expect(numberOrNull("12.5")).toBe(12.5);
    expect(numberOrNull(undefined)).toBeNull();
  });

  it("prices per-kg proforma lines by bale weight and refuses a missing or zero weight", () => {
    const input = {
      articleCode: "A",
      productName: "Alpha",
      quantity: 4,
      pricePerBale: "99",
      pricingMode: "PER_KG",
      pricePerKg: "2",
      weightPerBaleKg: "25",
    };
    expect(proformaLine(input)).toEqual({ articleCode: "A", name: "Alpha", quantity: 4, documentAmount: 200 });
    expect(proformaLine({ ...input, weightPerBaleKg: "0" }).documentAmount).toBeNull();
    expect(proformaLine({ ...input, pricePerKg: null }).documentAmount).toBeNull();
    expect(proformaLine({ ...input, pricingMode: "per_bale" }).documentAmount).toBe(396);
  });

  it("names every comparison status and keeps catalog fields only for a single match", () => {
    const result = compareDocument(
      [
        line("BAD", 0, 10),
        line("TWO", 1, 10),
        line("NONE", 1, 10),
        line("FREE", 1, 10),
        line("SAME", 2, 20),
        line("UP", 1, 10),
      ],
      [
        { articleCode: "two", sellingPrice: 5 },
        { articleCode: "TWO", sellingPrice: 6 },
        { articleCode: "FREE", sellingPrice: "" },
        { articleCode: "SAME", sellingPrice: "10", categoryId: 3, active: true, weightPerBaleKg: "45" },
        { articleCode: "UP", sellingPrice: 12 },
        { articleCode: " ", sellingPrice: 1 },
      ]
    );
    expect(result.rows.map((row) => row.status)).toEqual([
      "Invalid document line",
      "Ambiguous article",
      "Article not found",
      "Current price missing",
      "On target",
      "Current above document",
    ]);
    expect(result.rows[1]).toMatchObject({ categoryId: null, active: undefined, weightPerBaleKg: null });
    expect(result.rows[4]).toMatchObject({ categoryId: 3, active: true, weightPerBaleKg: 45, difference: 0 });
    expect(result).toMatchObject({ complete: false, unmatched: 4, matchedDocument: 30, currentTotal: 32 });
  });
});
