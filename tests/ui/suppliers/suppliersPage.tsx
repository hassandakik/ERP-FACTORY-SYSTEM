/** The Suppliers page with a directory, one supplier's ledger and its purchase orders, as the server answers them. */
import Suppliers from "@/pages/suppliers/Suppliers";
import type { SupplierLedgerRow, SupplierPurchaseOrder, SupplierWithStats } from "@/pages/suppliers/supplierDisplay";
import { screen } from "@testing-library/react";
import { EXCEL_APPEARANCE } from "../downloads";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const supplier = (
  id: number,
  legalName: string,
  fields: Partial<SupplierWithStats> = {}
): SupplierWithStats => ({
  id,
  code: `S${id}`,
  legalName,
  email: "",
  phone: null,
  address: null,
  taxId: null,
  paymentTerms: null,
  active: true,
  containerCount: 0,
  balance: 0,
  ...fields,
});

export const ledgerRow = (fields: Partial<SupplierLedgerRow>): SupplierLedgerRow => ({
  type: "voucher",
  date: "2026-03-01",
  companyId: 1,
  companyName: "Test Co",
  destinationCompanyId: null,
  destinationCompanyName: null,
  docNumber: "PV-1",
  voucherId: 11,
  description: "Goods",
  voucherType: "Purchase",
  debit: 0,
  credit: 0,
  balance: 0,
  ...fields,
});

export const order = (id: number, fields: Partial<SupplierPurchaseOrder> = {}): SupplierPurchaseOrder => ({
  id,
  companyId: 1,
  containerId: null,
  containerNumber: null,
  companyName: "Test Co",
  destinationCompanyId: null,
  destinationCompanyName: null,
  importDate: null,
  createdAt: "2026-01-05T00:00:00.000Z",
  itemsTotal: "100.00",
  freight: null,
  surcharge: null,
  fumigation: null,
  documentCharges: null,
  discount: null,
  otherCharges: null,
  ...fields,
});

export const LEDGER = [
  ledgerRow({ type: "opening", date: null, docNumber: "", voucherId: null, voucherType: "Opening", balance: 50 }),
  ledgerRow({
    credit: 500,
    balance: 550,
    containerNumber: "MSKU1",
    containerId: 71,
    destinationCompanyId: 2,
    destinationCompanyName: "Second Co",
  }),
  ledgerRow({ docNumber: "PAY-2", voucherId: 12, voucherType: "Payment", debit: 200, balance: 350 }),
  ledgerRow({ docNumber: "SV-3", voucherId: 13, voucherType: "Sales", credit: 25, balance: 375, companyId: 9 }),
];
export const ORDERS = [
  order(31, { containerId: 71, containerNumber: "MSKU1", importDate: "2026-02-10", freight: "30", discount: "5" }),
  order(32, { destinationCompanyId: 2, destinationCompanyName: "Second Co", importDate: "2026-03-10" }),
];
export const DIRECTORY = [
  supplier(1, "Zed Traders", { containerCount: 1, balance: 375 }),
  supplier(2, "Acme Mills", { active: false, containerCount: 3, balance: -20 }),
  supplier(3, "Quiet Supply"),
];

export function openSuppliers(options: RenderPageOptions = {}, embedded = false): RenderedPage {
  sessionStorage.clear(); // the page remembers its filters
  localStorage.clear();
  return renderPage(<Suppliers embedded={embedded} />, {
    route: "/suppliers",
    ...options,
    api: (api) => {
      api.get("/api/suppliers/stats", DIRECTORY);
      api.get("/api/companies", [
        { id: 1, name: "Test Co", companyType: "erp" },
        { id: 2, name: "Second Co", companyType: "erp" },
      ]);
      api.get("/api/suppliers/:id/unified-ledger", LEDGER);
      api.get("/api/suppliers/:id/purchase-orders", ORDERS);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      options.api?.(api);
    },
  });
}

/** Open Zed Traders and wait for its transactions. */
export async function openZed(page: RenderedPage): Promise<HTMLElement> {
  await page.user.click(await screen.findByTestId("row-supplier-1"));
  const dialog = await screen.findByRole("dialog", { name: "Zed Traders" });
  await screen.findByText("PAY-2");
  return dialog;
}
