import { describe, expect, it } from "vitest";
import { resolveScannedBalePrice } from "../server/services/factory/customer-orders/bale-scanning/scannedBalePrice";

describe("Factory loading bale price fallback", () => {
  it.each([undefined, null, "", "0", "0.00", "0.000000"])(
    "uses selling price when the proforma price is %s",
    (pricePerBale) => {
      expect(
        resolveScannedBalePrice({
          weightKg: "40.000",
          proformaPrice: { pricePerBale },
          sellingPrice: "85.00",
        })
      ).toBe("85.00");
    }
  );

  it("preserves the loading-specific agreed price ahead of proforma and selling price", () => {
    expect(
      resolveScannedBalePrice({
        weightKg: "40.000",
        containerPrice: "72.50",
        proformaPrice: { pricePerBale: "80.00" },
        sellingPrice: "100.00",
      })
    ).toBe("72.50");
  });

  it("preserves a positive proforma price and ignores an empty loading override", () => {
    expect(
      resolveScannedBalePrice({
        weightKg: "40.000",
        containerPrice: "0.00",
        proformaPrice: { pricePerBale: "80.00" },
        sellingPrice: "100.00",
      })
    ).toBe("80.00");
  });

  it("extends an agreed kg rate using the actual bale weight and exact cents rounding", () => {
    expect(
      resolveScannedBalePrice({
        weightKg: "3.000",
        proformaPrice: { pricingMode: "per_kg", pricePerKg: "1.115", pricePerBale: "0.00" },
        sellingPrice: "100.00",
      })
    ).toBe("3.35");
  });

  it("uses a per-bale selling price as a bale total when the old proforma kg rate is missing", () => {
    expect(
      resolveScannedBalePrice({
        weightKg: "40.000",
        proformaPrice: { pricingMode: "per_kg", pricePerKg: "0.00", pricePerBale: "0.00" },
        sellingPrice: "85.00",
      })
    ).toBe("85.00");
  });

  it("keeps an unresolved physical scan identifiable for the posting guard", () => {
    expect(
      resolveScannedBalePrice({
        weightKg: "40.000",
        containerPrice: "0",
        proformaPrice: { pricePerBale: "0.00" },
        sellingPrice: "0.00",
      })
    ).toBe("0.00");
  });
});
