/**
 * Page object and fixtures for the Retail supplier stock import dialog tests
 * (retail-import-*.test.tsx): the dialog mounted inside the app's ConfirmHost,
 * the supplier/location lists it loads, and real spreadsheet File objects.
 */
import { screen, within } from "@testing-library/react";
import { ConfirmHost } from "@/components/ConfirmHost";
import { RetailSupplierImportDialog } from "@/pages/retail/RetailSupplierImportDialog";
import type { CatalogPreview, SupplierPurchaseResult } from "@/pages/retail/retailSupplierImportTypes";
import type { FakeApi } from "../fakeApi";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const SUPPLIER = { id: 12, code: "SUP-12", legalName: "Atlas Fashion SARL", name: "Atlas" };
export const STORE = { id: 4, code: "STR", name: "Downtown Store", active: true };

export const CSV_HEADER = "Category,Brand,Size,Color,Quantity,Cost Price,Selling Price,Barcode";
/** Two valid lines: 3 × 7.50 + 2 × 7.50 = 37.50 for 5 units. */
export const VALID_CSV = [CSV_HEADER, "Shirts,Zara,M,Blue,3,7.5,20,ZR-0001", "Dresses,,S,,2,7.5,35,"].join("\n");

export const CATALOG: CatalogPreview = {
  decisions: [
    { rowNumber: 2, status: "existing-variant", productId: 5, variantId: 50, existingBarcode: "ZR-0001", messages: [] },
    {
      rowNumber: 3,
      status: "new-product",
      productId: null,
      variantId: null,
      existingBarcode: null,
      messages: ["Brand Other / No Brand will be used"],
    },
  ],
  barcodePlans: [
    { rowNumber: 2, action: "reuse", barcode: "ZR-0001", message: "" },
    { rowNumber: 3, action: "generate", barcode: null, message: "" },
  ],
  summary: { newProducts: 1, newVariants: 0, existingVariants: 1, conflicts: 0 },
};

export const PURCHASE: SupplierPurchaseResult = {
  replayed: false,
  operationId: 31,
  sackCode: "SACK-ID-000031",
  sackReference: "Blue sack",
  voucherId: 901,
  purchaseTotal: "37.50",
  baseTotal: "37.50",
  currency: "USD",
  items: [
    { rowNumber: 2, variantId: 50, barcode: "ZR-0001", quantity: 3 },
    { rowNumber: 3, variantId: 51, barcode: "2000000000015", quantity: 2 },
  ],
};

export function csvFile(text: string, name = "sack.csv"): File {
  return new File([text], name, { type: "text/csv" });
}

export function openImport(
  options: RenderPageOptions = {},
  onOpenChange: (open: boolean) => void = () => undefined
): RenderedPage {
  return renderPage(
    <>
      <RetailSupplierImportDialog open onOpenChange={onOpenChange} />
      <ConfirmHost />
    </>,
    {
      ...options,
      company: { companyType: "retail", ...options.company },
      api: (api: FakeApi) => {
        api.get("/api/suppliers", [SUPPLIER]);
        api.get("/api/locations", [STORE, { id: 9, code: "OLD", name: "Closed Store", active: false }]);
        api.post("/api/retail/supplier-import/catalog-preview", CATALOG);
        options.api?.(api);
      },
    }
  );
}

export async function upload(page: RenderedPage, file: File) {
  await page.user.upload(screen.getByLabelText("Upload Excel / CSV *"), file);
}

export async function choose(page: RenderedPage, label: string, option: string | RegExp) {
  await page.user.click(screen.getByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

/** Supplier and location chosen, valid spreadsheet uploaded and the catalog check settled. */
export async function readyImport(page: RenderedPage, file = csvFile(VALID_CSV)) {
  await screen.findByRole("dialog", { name: /Supplier Stock Import/ });
  await choose(page, "Supplier *", "Atlas Fashion SARL");
  await choose(page, "Receiving location *", "Downtown Store (STR)");
  await upload(page, file);
  await screen.findByText(/Catalog: 1 new styles/);
}

export function confirmButton() {
  return screen.getByRole("button", { name: "Confirm supplier purchase" });
}

export async function acceptConfirmation(page: RenderedPage) {
  const dialog = await screen.findByRole("alertdialog", { name: "Receive these items from the supplier?" });
  await page.user.click(within(dialog).getByRole("button", { name: "Receive and post" }));
}
