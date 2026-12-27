import { describe, expect, it } from "vitest";
import { getSheetImportCurrency } from "../shared/poImportCurrency";
import { applyExplicitImportCurrency } from "../server/routes/import/poImportCurrency";
import { parsePoImportSheetRows } from "../server/routes/import/poImportExcelParser";
import { findPreviewContainer } from "../server/services/import/po-import-preview";
import { poImportRequestInput } from "../server/routes/import/poImportRequestSchema";

const zambia = { baseCurrency: "USD", displayCurrency: "ZMW" };
const mali = { baseCurrency: "USD", displayCurrency: "CFA" };
const containerNumber = "MRSU7090960";

async function previewFor(currencies: (string | undefined)[]) {
  const parsed = await parsePoImportSheetRows(
    currencies.map((currency, index) => ({
      PO_Number: "PO-2024-0116539",
      Container_Number: containerNumber,
      Item_Barcode: `HMD${11001 + index}`,
      Quantity: 2,
      Rate: 120,
      Currency: currency,
      Freight: index === 0 ? 3750 : 0,
      Document_Charges: index === 0 ? 710 : 0,
    })),
    { allStockItems: [], getStockItemByCodeOrAlias: async () => undefined }
  );
  if (!parsed.ok) throw new Error("Expected a valid PO preview");
  const payload = poImportRequestInput.body.parse({ preview: parsed.preview, containerNumber });
  const result = findPreviewContainer(payload.preview, containerNumber);
  if (!result) throw new Error("Expected the selected container");
  return result.container;
}

describe("ERP PO invoice currency from Excel", () => {
  it("accepts the screenshot's USD-labelled Zambia import without a redundant request selection", async () => {
    const preview = await previewFor(Array.from({ length: 141 }, () => "USD"));
    expect(getSheetImportCurrency(preview.items)).toBe("USD");
    expect(applyExplicitImportCurrency(preview.items, undefined, zambia)).toEqual([]);
    expect(preview.items.every((item) => item.currency === "USD")).toBe(true);
    expect(preview.charges).toMatchObject({ freight: 3750, documentCharges: 710 });
    expect(preview.items[0].rate).toBe(120);
  });

  it("infers explicitly labelled Kwacha, preserving amounts for the historical FX step", async () => {
    const preview = await previewFor([" zmw ", "ZMW"]);
    expect(getSheetImportCurrency(preview.items)).toBe("ZMW");
    expect(applyExplicitImportCurrency(preview.items, undefined, zambia)).toEqual([]);
    expect(preview.items.map((item) => item.currency)).toEqual(["ZMW", "ZMW"]);
    expect(preview.items.map((item) => item.rate)).toEqual([120, 120]);
  });

  it("does not confuse missing worksheet cells with explicit USD", async () => {
    const { items } = await previewFor([undefined, " "]);
    expect(items.map((item) => item.currency)).toEqual(["USD", "USD"]);
    expect(getSheetImportCurrency(items)).toBe("");
    expect(applyExplicitImportCurrency(items, undefined, zambia)).toEqual([
      expect.stringContaining("Select the invoice currency"),
    ]);
    expect(applyExplicitImportCurrency(items, "ZMW", zambia)).toEqual([]);
    expect(items.map((item) => item.currency)).toEqual(["ZMW", "ZMW"]);
  });

  it("requires a manual choice for partly labelled and legacy previews", async () => {
    const { items } = await previewFor(["ZMW", undefined]);
    expect(getSheetImportCurrency(items)).toBe("");
    expect(applyExplicitImportCurrency(items, "ZMW", zambia)).toEqual([]);
    const legacy = items.map((item) => ({ ...item, currency: "USD", currencyExplicit: undefined }));
    expect(getSheetImportCurrency(legacy)).toBe("");
    expect(applyExplicitImportCurrency(legacy, undefined, zambia)).toHaveLength(1);
    expect(applyExplicitImportCurrency(legacy, "USD", zambia)).toEqual([]);
  });

  it("rejects conflicting or unsupported labels without relabelling any row", async () => {
    const { items } = await previewFor([undefined, "USD", "ZMW", "EUR"]);
    expect(getSheetImportCurrency(items)).toBe("");
    expect(applyExplicitImportCurrency(items, "ZMW", zambia)).toHaveLength(2);
    expect(items.map((item) => item.currency)).toEqual(["USD", "USD", "ZMW", "EUR"]);
  });

  it("keeps other companies' existing sheet-driven behaviour", async () => {
    const { items } = await previewFor(["USD", undefined]);
    expect(applyExplicitImportCurrency(items, undefined, mali)).toEqual([]);
    expect(items.map((item) => item.currency)).toEqual(["USD", "USD"]);
    expect(applyExplicitImportCurrency(items, "ZMW", mali)).toHaveLength(1);
  });
});
