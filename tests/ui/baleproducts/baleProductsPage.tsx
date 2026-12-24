/** Mount Bale Products in the factory with a small catalog. */
import { screen } from "@testing-library/react";
import BaleProducts from "@/pages/baleproducts/BaleProducts";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const PRODUCTS = "/api/factory/bale-products";
export const CATEGORIES = "/api/factory/categories";

export const product = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  id,
  companyId: 1,
  code: `BP-${id}`,
  articleCode: `ART${id}`,
  name,
  nameAr: null,
  categoryId: 1,
  source: null,
  description: null,
  weightPerBaleKg: "45.00",
  productionPrice: "9.00",
  sellingPrice: "20.00",
  labelDesignColor: null,
  active: true,
  ...over,
});

export const catalog = [
  product(1, "Shirts", { source: "UK" }),
  product(2, "Trousers", { sellingPrice: "0", categoryId: 2, weightPerBaleKg: "25.00" }),
  product(3, "Old stock", { active: false }),
];
const category = (id: number, name: string) => ({
  id,
  companyId: 1,
  name,
  nameAr: null,
  isActive: true,
  deletedAt: null,
});

export async function openProducts(options: RenderPageOptions = {}): Promise<RenderedPage> {
  const page = renderPage(<BaleProducts />, {
    appMode: "factory",
    role: "Admin",
    ...options,
    api: (api) => {
      api.get("/api/factory/my-access", {
        companyId: 1,
        hasFactoryAccess: true,
        hiddenCostFields: [],
        hideAllCosts: false,
      });
      api.get("/api/factory/settings", {});
      api.get(PRODUCTS, catalog);
      api.get(CATEGORIES, [category(1, "Tops"), category(2, "Bottoms")]);
      options.api?.(api);
    },
  });
  await screen.findByTestId("row-product-1");
  return page;
}
