import { describe, expect, it } from "vitest";
import { barcodeLabelDocument, LABEL_IMAGES_WAIT_MS } from "./barcodeLabelDocument";

const barcode = {
  id: 1,
  companyId: 1,
  barcode: "HMD-000123",
  category: "Shoes",
  grade: "A",
  origin: null,
  printed: false,
  used: false,
  createdAt: "2026-12-31T00:00:00.000Z",
};

describe("barcodeLabelDocument", () => {
  it("draws one label per barcode with its image, number and details", () => {
    const html = barcodeLabelDocument([
      barcode,
      { ...barcode, id: 2, barcode: "HMD-000124", category: null, grade: null },
    ]);

    expect(html.match(/class="label"/g)).toHaveLength(2);
    expect(html).toContain('<div class="barcode-text">HMD-000123</div>');
    expect(html).toContain('<div class="barcode-info">Shoes | A</div>');
    expect(html.match(/class="barcode-info"/g)).toHaveLength(1);
  });

  it("holds no script: the security policy blocks one, so the opening screen prints the page", () => {
    const html = barcodeLabelDocument([barcode]);

    expect(html).not.toMatch(/<script|onload|onclick/i);
    expect(LABEL_IMAGES_WAIT_MS).toBeGreaterThanOrEqual(5_000);
  });
});
