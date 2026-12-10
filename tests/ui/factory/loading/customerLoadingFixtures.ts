/**
 * Customer 8 (Lusaka Traders) for Customer Loading: Mixed shirts loaded 3 times
 * (30 bales, 1,500 kg); Kids wear and Shoes never loaded.
 */
import type { CustomerLoadingProduct, CustomerLoadingResponse } from "@/pages/factory/bales-hub/customerLoadingTypes";

export const PRODUCTS = "/api/factory/customer-loading/products";
export const today = new Date().toISOString().slice(0, 10);

function product(overrides: Partial<CustomerLoadingProduct>): CustomerLoadingProduct {
  return {
    id: 1,
    code: "C1",
    articleCode: "SHIRT-A",
    name: "Mixed shirts",
    nameAr: "قمصان",
    categoryId: 1,
    categoryName: "Clothing",
    categoryNameAr: null,
    weightPerBaleKg: "50",
    sellingPrice: "80",
    productionPrice: "60",
    active: true,
    totalBalesLoaded: 30,
    totalKgLoaded: 1500,
    loadingCount: 3,
    lastLoadedAt: "2026-11-02T00:00:00Z",
    loadingStatus: "LOADED",
    ...overrides,
  };
}

const neverLoaded = { totalBalesLoaded: 0, totalKgLoaded: 0, loadingCount: 0, lastLoadedAt: null } as const;
export const loading: CustomerLoadingResponse = {
  customer: { id: 8, legalName: "Lusaka Traders" },
  summary: {
    totalProducts: 3,
    loadedProducts: 1,
    neverLoadedProducts: 2,
    productCoveragePct: 33.3,
    totalBalesLoaded: 30,
    totalKgLoaded: 1500,
  },
  products: [
    product({}),
    product({
      id: 2,
      code: "C2",
      articleCode: "KIDS",
      name: "Kids wear",
      nameAr: null,
      weightPerBaleKg: "25",
      sellingPrice: "100",
      productionPrice: null,
      loadingStatus: "NEVER_LOADED",
      ...neverLoaded,
    }),
    product({
      id: 3,
      code: "C3",
      articleCode: null,
      name: "Shoes",
      categoryName: "Footwear",
      weightPerBaleKg: "40",
      sellingPrice: "120",
      loadingStatus: "NEVER_LOADED",
      ...neverLoaded,
    }),
  ],
};
