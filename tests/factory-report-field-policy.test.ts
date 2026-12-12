import { describe, expect, it } from "vitest";
import { factoryReportVisibility, canReadPriceComparison, maskMixCosts, maskCatalogPrices, maskReportFields } from "../server/services/security/factoryReportFieldPolicy";

const base = { hidden: [], hideAllCosts: false, hideAvgCost: false, hideSellingPrice: false, posViewOnly: false, costGrant: true, sellGrant: true, documentGrant: true };

describe("Factory audited report fields", () => {
  it("preserves exact historical costs for permitted readers", () => {
    const row = { id: 1, weightKg: "12", costPerKg: "2.50", totalCost: "30.00", recordedUnvalued: false };
    expect(maskMixCosts(row, factoryReportVisibility(base).costs)).toEqual(row);
  });
  it("redacts amounts and unvalued indicators without dropping identity or weight", () => {
    const row = { id: 1, weightKg: "12", costPerKg: "2.50", totalCost: "30.00", recordedUnvalued: false };
    expect(maskMixCosts(row, factoryReportVisibility({ ...base, hidden: ["production_report_costing"] }).costs)).toEqual({
      id: 1, weightKg: "12", costPerKg: null, totalCost: null, recordedUnvalued: null, costVisible: false,
    });
  });
  it("rejects pricing on role denial, profile denial and company settings", () => {
    for (const restriction of [{ sellGrant: false }, { documentGrant: false }, { hideSellingPrice: true }, { hideAllCosts: true }, { posViewOnly: true }, { hidden: ["hide_proforma_price"] }]) {
      expect(canReadPriceComparison({ fullAccess: true, wholeCompany: true, visibility: factoryReportVisibility({ ...base, ...restriction }), hidden: [], kind: "invoice" })).toBe(false);
    }
  });
  it("requires full company scope and the corresponding tab", () => {
    const input = { fullAccess: true, wholeCompany: true, visibility: factoryReportVisibility(base), hidden: [], kind: "proforma" };
    expect(canReadPriceComparison(input)).toBe(true);
    expect(canReadPriceComparison({ ...input, fullAccess: false })).toBe(false);
    expect(canReadPriceComparison({ ...input, wholeCompany: false })).toBe(false);
    expect(canReadPriceComparison({ ...input, hidden: ["hide_invoicing_proformas_tab"] })).toBe(false);
    expect(canReadPriceComparison({ ...input, kind: "other" })).toBe(false);
  });
  it("does not expose prices through alternate catalog projections", () => {
    const row = { id: 1, sellingPrice: "8", productionPrice: "4", quantity: 10 };
    expect(maskCatalogPrices(row, factoryReportVisibility({ ...base, hideAllCosts: true }))).toEqual({ id: 1, sellingPrice: null, productionPrice: null, quantity: 10 });
    expect(maskReportFields(row, false, ["sellingPrice"])).toEqual({ ...row, sellingPrice: null });
  });
});
