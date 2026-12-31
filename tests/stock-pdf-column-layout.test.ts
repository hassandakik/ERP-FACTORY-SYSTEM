import { describe, expect, it } from "vitest";
import { createStockPdfDocument, X_RIGHT } from "../server/helpers/createStockPdfDocument";

const COL_NUM_W = 58;
const COL_UOM_W = 28;
const dimensions = { COL_NUM_W, COL_UOM_W };

describe("stock report PDF column layout", () => {
  it("places quantity and UOM before rate and total value without overlap", async () => {
    const { doc, pdfReady, X_NUM, X_RATE, X_VAL, COL_RATE_W, COL_VAL_W } = await createStockPdfDocument(
      dimensions,
      true,
      1
    );
    doc.end();
    await pdfReady;

    const qtyLeft = X_NUM - COL_NUM_W;
    const qtyRight = X_NUM + 4 + COL_UOM_W;
    const rateLeft = X_RATE - COL_RATE_W;
    const valueLeft = X_VAL - COL_VAL_W;

    expect(qtyLeft).toBeGreaterThanOrEqual(282);
    expect(qtyRight).toBeLessThan(rateLeft);
    expect(X_RATE).toBe(valueLeft);
    expect(X_VAL).toBeLessThanOrEqual(X_RIGHT);
    expect(COL_RATE_W).toBe(80);
    expect(COL_VAL_W).toBe(95);
  });

  it("keeps quantity at the original right edge when cost is hidden", async () => {
    const { doc, pdfReady, X_NUM, X_RATE, X_VAL, COL_RATE_W, COL_VAL_W } = await createStockPdfDocument(
      dimensions,
      false,
      1
    );
    doc.end();
    await pdfReady;

    expect(X_NUM + 4 + COL_UOM_W).toBe(X_RIGHT);
    expect([X_RATE, X_VAL, COL_RATE_W, COL_VAL_W]).toEqual([0, 0, 0, 0]);
  });
});
