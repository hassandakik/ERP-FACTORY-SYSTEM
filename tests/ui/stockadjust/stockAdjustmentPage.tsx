/** Mount the Production / Consumption (stock adjustment) voucher form and drive its spreadsheet. */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { StockAdjustmentForm } from "@/pages/vouchers/StockAdjustmentForm";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export interface StockItemRow {
  id: number;
  code: string;
  name: string;
  uom: string;
}

export interface InventoryRow {
  stockItemId: number;
  quantity: string;
  averageRate: string;
}

export const COTTON: StockItemRow = { id: 11, code: "COT", name: "Cotton Bale", uom: "BL" };
export const DENIM: StockItemRow = { id: 12, code: "DEN", name: "Denim Roll", uom: "BL" };
export const WOOL: StockItemRow = { id: 13, code: "WOL", name: "Wool Pack", uom: "BL" };

export const WAREHOUSE = { id: 3, code: "WH", name: "Warehouse" };
export const SHOP = { id: 4, code: "SH", name: "Annex Shop" };

export const WAREHOUSE_STOCK: InventoryRow[] = [
  { stockItemId: COTTON.id, quantity: "40", averageRate: "12.5" },
  { stockItemId: DENIM.id, quantity: "8", averageRate: "30" },
];

export function openAdjustmentForm(
  options: RenderPageOptions & { voucherIdToEdit?: number | null } = {}
): RenderedPage {
  const { voucherIdToEdit = null, ...rest } = options;
  return renderPage(<StockAdjustmentForm voucherIdToEdit={voucherIdToEdit} isPOS={false} />, {
    route: "/vouchers?tab=adjustment",
    ...rest,
    api: (api) => {
      api.get("/api/stock-items/light", [WOOL, COTTON, DENIM]);
      api.get("/api/locations", [WAREHOUSE, SHOP]);
      api.get("/api/locations/:id/inventory", ({ params }) => (params.id === "3" ? WAREHOUSE_STOCK : []));
      rest.api?.(api);
    },
  });
}

export async function chooseLocation(page: RenderedPage, name: string): Promise<void> {
  await page.user.click(await screen.findByRole("combobox", { name: "Location" }));
  await page.user.click(await screen.findByRole("option", { name }));
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Location" })).toHaveTextContent(name));
}

/** Pick an item in a desktop row by typing in its item cell and pressing Enter on the first match. */
export async function pickItem(page: RenderedPage, row: number, search: string): Promise<void> {
  const cell = screen.getByTestId(`input-adjustment-item-${row}`);
  await page.user.click(cell);
  await page.user.type(cell, search);
  await page.user.keyboard("{Enter}");
  await waitFor(() => expect(screen.getByTestId(`input-adjustment-qty-${row}`)).toHaveFocus());
}

export async function setQuantity(page: RenderedPage, row: number, quantity: string): Promise<void> {
  const field = screen.getByTestId(`input-adjustment-qty-${row}`);
  await page.user.clear(field);
  await page.user.type(field, quantity);
}

export async function setRate(page: RenderedPage, row: number, rate: string): Promise<void> {
  const field = screen.getByTestId(`input-adjustment-rate-${row}`);
  await page.user.clear(field);
  await page.user.type(field, rate);
}

/** "p" makes a row a production line, "c" a consumption line. */
export async function setType(page: RenderedPage, row: number, key: "p" | "c"): Promise<void> {
  await page.user.click(screen.getByTestId(`input-adjustment-type-${row}`));
  await page.user.keyboard(key);
}

export async function addRow(page: RenderedPage): Promise<void> {
  await page.user.click(screen.getByTestId("button-add-adjustment-row"));
}

export async function save(page: RenderedPage): Promise<void> {
  await page.user.click(screen.getByTestId("button-save-adjustment-voucher"));
}
