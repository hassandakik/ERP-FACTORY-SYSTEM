/** Container 5 from supplier 4 and what was compared, as server/routes/container-loaded-items answers. */
import { screen } from "@testing-library/react";
import ContainerVerification from "@/pages/containerverification/ContainerVerification";
import type { ComparisonItem, LoadedItem, VerificationResult } from "@/pages/containerverification/types";
import type { FakeApi } from "../fakeApi";
import { renderPage } from "../pageHarness";

export const loaded: LoadedItem = {
  id: 1,
  containerId: 5,
  barcode: "A1",
  itemName: "Shirts",
  qty: 10,
  weightPerBale: "45.000",
  pricePerBale: "100.00",
};

function compared(name: string, over: Partial<ComparisonItem>): ComparisonItem {
  return {
    barcode: `B-${name}`,
    itemName: name,
    expectedQty: 10,
    loadedQty: 10,
    expectedWeightPerBale: 45,
    loadedWeightPerBale: 45,
    expectedWeightTotal: 450,
    loadedWeightTotal: 450,
    expectedPricePerBale: 100,
    loadedPricePerBale: 100,
    expectedTotalValue: 1000,
    loadedTotalValue: 1000,
    statusQty: "MATCH",
    priceStatus: "MATCH",
    priceDiffPerBale: 0,
    totalPriceDiff: 0,
    ...over,
  };
}

export const result: VerificationResult = {
  proforma: { id: 20, reference: "PF-20" },
  containerId: 5,
  supplierId: 4,
  comparison: [
    compared("Shirts", { loadedQty: 13, statusQty: "OVER_LOADED" }),
    compared("Shoes", { loadedQty: 6, statusQty: "UNDER_LOADED" }),
    compared("Bags", { loadedQty: 0, statusQty: "MISSING_FROM_LOADED" }),
    compared("Toys", {
      expectedQty: 0,
      loadedQty: 2,
      loadedWeightTotal: 90,
      loadedTotalValue: 200,
      statusQty: "LOADED_NOT_IN_PROFORMA",
    }),
    compared("Coats", {
      loadedPricePerBale: 110,
      priceStatus: "PRICE_DIFF",
      priceDiffPerBale: 10,
      totalPriceDiff: 100,
    }),
    compared("Hats", { loadedPricePerBale: 95, priceStatus: "PRICE_DIFF", priceDiffPerBale: -5, totalPriceDiff: -50 }),
  ],
  aliasConflicts: [
    { aliasCode: "X9", aliasedToCode: "A1", aliasedToName: "Shirts", ownerCode: "X9", ownerName: "Belts" },
  ],
};

export const SUMMARY = "/api/suppliers/4/containers/5/verification-summary";

export async function openVerification(setup?: (api: FakeApi) => void, query = "", role = "Admin") {
  const page = renderPage(<ContainerVerification />, {
    route: `/containers/5/verification${query}`,
    role,
    path: "/containers/:containerId/verification",
    api: (api) => {
      api.get("/api/containers/5", { container: { id: 5, containerNumber: "MSKU5", supplierId: 4, companyId: 1 } });
      api.get("/api/containers/5/loaded-items", [loaded]);
      api.post("/api/containers/5/auto-populate-loaded-items", {
        imported: 1,
        skipped: 0,
        replaced: 1,
        items: [loaded],
      });
      api.get("/api/suppliers", [
        { id: 4, legalName: "Textile Ltd", code: "SUP4" },
        { id: 6, legalName: "", code: "SUP6" },
      ]);
      api.get("/api/suppliers/4/proformas", [
        { id: 20, reference: "PF-20", companyId: 1, isStarred: false },
        { id: 21, reference: "PF-21", companyId: 1, isStarred: true },
        { id: 22, reference: "PF-22", companyId: 1, destinationCompanyId: 8, isStarred: true },
      ]);
      api.get(SUMMARY, result);
      setup?.(api);
    },
  });
  await screen.findByRole("heading", { name: /^Loaded Items/ });
  return page;
}
