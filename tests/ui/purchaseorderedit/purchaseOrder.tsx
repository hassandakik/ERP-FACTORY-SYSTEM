/** Opens the purchase order editor on a PO shaped like GET /api/purchase-orders/:id. */
import { screen } from "@testing-library/react";
import PurchaseOrderEdit from "@/pages/purchaseorderedit/PurchaseOrderEdit";
import type { LinkedPoEditContext, PurchaseOrder } from "@/pages/purchaseorderedit/types";
import { renderPage, type RenderPageOptions } from "../pageHarness";

export const PO = "/api/purchase-orders/70";

export const purchaseOrder = (fields: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  id: 70,
  poNumber: "PO-70",
  supplierId: 5,
  supplierName: "Fripes SA",
  supplierCode: "FRI",
  containerId: 9,
  containerNumber: "CONT9",
  currency: "USD",
  itemsTotal: "250.00",
  freight: "100.00",
  surcharge: "10.00",
  fumigation: "5.00",
  documentCharges: "3.00",
  discount: "8.00",
  otherCharges: "2.00",
  status: "Open",
  items: [
    { id: 1, stockItemId: 11, itemName: "Shoes", quantity: "10", rate: "20.00", lineTotal: "200.00" },
    { id: 2, stockItemId: 12, itemName: "", quantity: "5", rate: "10.00", lineTotal: "50.00" },
  ],
  freightPaidBy: "supplier",
  freightOwnAccountId: null,
  freightParentAccountId: null,
  linkedEdit: null,
  ...fields,
});

export const linkedEdit = (fields: Partial<LinkedPoEditContext> = {}): LinkedPoEditContext => ({
  tradeId: 33,
  version: 4,
  originKind: "excel",
  editable: true,
  freightContext: null,
  rows: [
    { lineLinkId: 501, localLineId: 1 },
    { lineLinkId: 502, localLineId: 2 },
  ],
  ...fields,
});

export async function openPurchaseOrder(po: PurchaseOrder = purchaseOrder(), options: RenderPageOptions = {}) {
  const properties = options.company?.companyType === "properties" ? "/properties" : "";
  const page = renderPage(<PurchaseOrderEdit />, {
    route: `${properties}/purchase-orders/70/edit`,
    ...options,
    api: (api) => {
      api.get(PO, po);
      api.get("/api/stock-items/light", [
        { id: 11, name: "Shoes", code: "SH" },
        { id: 12, name: "Bags", code: "BG" },
        { id: 13, name: "Hats", code: "HT" },
      ]);
      api.get("/api/purchase-orders/parent-freight-accounts", [
        { id: 61, name: "Parent Bank", code: "PB", accountType: "Bank" },
      ]);
      api.get("/api/ledger-accounts", [{ id: 62, name: "Own Freight", code: "OF" }]);
      options.api?.(api);
    },
  });
  await screen.findByText(/Container: CONT9/);
  return page;
}
