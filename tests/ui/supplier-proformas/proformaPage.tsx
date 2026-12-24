/** Supplier 4's proformas, as server/routes/supplier-proforma answers. */
import { screen } from "@testing-library/react";
import SupplierProformas from "@/pages/supplier-proformas/SupplierProformas";
import type { Proforma, ProformaLine } from "@/pages/supplier-proformas/supplierProformaLineModel";
import type { FakeApi } from "../fakeApi";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export const PROFORMAS = "/api/suppliers/4/proformas";

export const line = (over: Partial<ProformaLine> = {}): ProformaLine => ({
  id: 31,
  proformaId: 20,
  barcode: "A1",
  itemName: "Shirts",
  qty: 10,
  weightPerBale: "45.000",
  pricePerBale: "25.50",
  ...over,
});
export const proforma = (over: Partial<Proforma> = {}): Proforma => ({
  id: 20,
  companyId: 1,
  supplierId: 4,
  reference: "PF-20",
  notes: "First order",
  isStarred: true,
  destinationCompanyId: null,
  createdAt: "2026-03-02T10:00:00.000Z",
  updatedAt: "2026-03-02T10:00:00.000Z",
  ...over,
});

export async function openProformas(setup?: (api: FakeApi) => void, options: RenderPageOptions = {}) {
  const page = renderPage(<SupplierProformas />, {
    route: "/suppliers/4/proformas",
    path: "/suppliers/:supplierId/proformas",
    ...options,
    api: (api) => {
      api.get("/api/companies", [
        { id: 1, name: "Company One" },
        { id: 8, name: "Kasama Branch", parentCompanyId: 1 },
        { id: 9, name: "Someone else" },
      ]);
      api.get(PROFORMAS, [
        proforma(),
        proforma({ id: 21, reference: "PF-21", isStarred: false, destinationCompanyId: 8, notes: null }),
      ]);
      api.get(`${PROFORMAS}/20`, {
        ...proforma(),
        lines: [line(), line({ id: 32, barcode: "B1", itemName: "Bags", qty: 3, pricePerBale: "10.10" })],
      });
      api.get(`${PROFORMAS}/21`, { ...proforma({ id: 21, reference: "PF-21", notes: null }), lines: [] });
      setup?.(api);
    },
  });
  await screen.findByRole("heading", { name: "Supplier Proformas" });
  return page;
}
export type ProformaPage = Awaited<ReturnType<typeof openProformas>>;

export async function openOne(page: ProformaPage, id = 20) {
  await page.user.click(await screen.findByTestId(`row-proforma-${id}`));
  await screen.findByTestId("button-export-excel");
}
