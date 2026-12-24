/** Container 42 on its own page, as GET /api/containers/:id answers. */
import { screen } from "@testing-library/react";
import ContainerDetailPage from "@/pages/container-detail-page/ContainerDetailPage";
import type { LinkedContainerTrade } from "@/pages/containers/types";
import type { FakeApi } from "../fakeApi";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export const CONTAINER = "/api/containers/42";

export const container = (over: object = {}, rest: object = {}) => ({
  container: {
    id: 42,
    containerNumber: "MSKU42",
    status: "OTW",
    importDate: "2026-08-01",
    supplierId: 7,
    itemsTotal: "100.00",
    chargesTotal: "30.00",
    grandTotal: "130.00",
    ...over,
  },
  pos: [
    {
      id: 9,
      poNumber: "PO-9",
      currency: "USD",
      itemsTotal: "100.00",
      freight: "30.00",
      items: [
        { id: 91, itemName: "Shirts", quantity: "2.500", rate: "20", lineTotal: "50" },
        { id: 92, itemName: "", stockItemName: "Bags", quantity: "1", rate: "50", lineTotal: "50" },
      ],
    },
  ],
  charges: [{ chargeType: "Freight", amount: "30" }],
  offloadId: null,
  ...rest,
});

/** What the receiving company sees of a container its sister company bought. */
export const receivedTrade: LinkedContainerTrade = {
  id: 5,
  version: 3,
  sourceCompanyId: 2,
  destinationCompanyId: 1,
  destinationPoId: 9,
  destinationView: true,
  saleAvailable: true,
  correctionAvailable: true,
  received: {
    id: 6,
    postingDate: "2026-08-10",
    locationId: 1,
    landedCost: "130.10",
    localChargeTotal: "9.95",
    localChargeVoucherId: 77,
  },
};

/** The body of GET /api/containers/:id/export. */
export const exported = {
  container: { containerNumber: "MSKU42", numberPlate: "T-1" },
  supplier: { code: "ACME" },
  purchaseOrders: [
    {
      lineItems: [
        { stockItemCode: "S1", stockItemName: "Shirts", quantity: "2.5", rate: "20", lineTotal: "50" },
        { stockItemCode: "B1", stockItemName: "Bags", quantity: "1", rate: "50", lineTotal: "50" },
      ],
    },
  ],
};

export async function openContainer(setup?: (api: FakeApi) => void, options: RenderPageOptions = {}) {
  const page = renderPage(<ContainerDetailPage />, {
    route: "/containers/42",
    path: "/containers/:id",
    ...options,
    api: (api) => {
      api.get(CONTAINER, container());
      api.get("/api/suppliers", [{ id: 7, code: "ACME", legalName: "Acme Supplier" }]);
      api.get("/api/customers", [{ id: 3, legalName: "Kasama Traders" }]);
      api.get("/api/ledger-accounts", [
        { id: 8, name: "Commission Income", code: "INC-8", accountType: "Income", active: true },
      ]);
      api.get(`${CONTAINER}/export`, exported);
      setup?.(api);
    },
  });
  await screen.findByTestId("text-container-number");
  return page;
}

export async function pick(page: Awaited<ReturnType<typeof openContainer>>, menu: "Actions" | "Export", item: string) {
  await page.user.click(screen.getByRole("button", { name: menu }));
  await page.user.click(await screen.findByRole("menuitem", { name: item }));
}
