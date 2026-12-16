/**
 * Mount the stock transfer voucher form with one company's locations, stock
 * items and per-location inventory, plus page-object helpers that drive it the
 * way a user does: source sidebar, item sidebar, quantity and rate cells.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { StockTransferForm } from "@/pages/vouchers/StockTransferForm";
import type { StockTransferFormProps } from "@/pages/vouchers/stocktransferform/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import type { FakeApi } from "../fakeApi";

export const MAIN = { id: 1, code: "MS", name: "Main Store" };
export const BRANCH = { id: 2, code: "BR", name: "Branch Shop" };
export const WAREHOUSE = { id: 3, code: "WH", name: "Warehouse" };
export const LOCATIONS = [MAIN, BRANCH, WAREHOUSE];

export const RICE = { id: 11, code: "RICE", name: "Rice 25kg", uom: "bag" };
export const OIL = { id: 12, code: "OIL", name: "Oil 5L", uom: "can" };
export const SUGAR = { id: 13, code: "SUG", name: "Sugar 1kg", uom: "bag" };
export const STOCK_ITEMS = [RICE, OIL, SUGAR];

export interface InventoryRow {
  stockItemId: number;
  stockItemName: string;
  stockItemCode?: string;
  quantity?: string;
  averageRate?: string;
}

export const WAREHOUSE_STOCK: InventoryRow[] = [
  { stockItemId: RICE.id, stockItemName: RICE.name, stockItemCode: RICE.code, quantity: "40", averageRate: "12.50" },
  { stockItemId: OIL.id, stockItemName: OIL.name, stockItemCode: OIL.code, quantity: "6", averageRate: "8" },
  { stockItemId: SUGAR.id, stockItemName: SUGAR.name, stockItemCode: SUGAR.code, quantity: "0", averageRate: "2" },
];

export const MAIN_STOCK: InventoryRow[] = [
  { stockItemId: RICE.id, stockItemName: RICE.name, stockItemCode: RICE.code, quantity: "15", averageRate: "13" },
];

/** Routes every stock transfer screen reads before the user does anything. */
export function stockTransferRoutes(api: FakeApi): void {
  api.get("/api/stock-items/light", STOCK_ITEMS);
  api.get("/api/locations", LOCATIONS);
  api.get("/api/my-locations", [MAIN]);
  api.get("/api/locations/:id/inventory", ({ params }) =>
    params.id === String(WAREHOUSE.id) ? WAREHOUSE_STOCK : params.id === String(MAIN.id) ? MAIN_STOCK : []
  );
}

export function openTransferForm(
  props: Partial<StockTransferFormProps> = {},
  options: RenderPageOptions = {}
): RenderedPage {
  return renderPage(<StockTransferForm voucherIdToEdit={null} isPOS={false} {...props} />, {
    route: "/vouchers?tab=transfer",
    ...options,
    api: (api) => {
      stockTransferRoutes(api);
      options.api?.(api);
    },
  });
}

/** Pick the destination in the "To:" select. */
export async function chooseDestination(page: RenderedPage, name: string): Promise<void> {
  await page.user.click(await screen.findByTestId("select-destination-location"));
  await page.user.click(await screen.findByRole("option", { name }));
}

/** The desktop sidebar card under a heading ("Select Source", "Search Items"). */
export async function sidebar(heading: string): Promise<HTMLElement> {
  const title = await screen.findByRole("heading", { name: heading });
  return defined(
    defined(title.parentElement, "title.parentElement").parentElement,
    "title.parentElement!.parentElement"
  ).parentElement as HTMLElement;
}

/** Focus row's Source cell and pick a location from the "Select Source" sidebar. */
export async function chooseSource(page: RenderedPage, row: number, name: string): Promise<void> {
  await page.user.click(screen.getByTestId(`input-source-${row}`));
  await page.user.click(within(await sidebar("Select Source")).getByRole("button", { name }));
  // The page then moves focus to the row's item cell; let it land before the next step.
  await waitFor(() => expect(screen.getByTestId(`input-item-name-${row}`)).toHaveFocus());
}

/** Focus row's Item cell and click the item in the "Search Items" sidebar. */
export async function chooseItem(page: RenderedPage, row: number, name: string): Promise<void> {
  await page.user.click(screen.getByTestId(`input-item-name-${row}`));
  const panel = await sidebar("Search Items");
  const option = await within(panel).findByRole("button", { name: new RegExp(`^${name}`) });
  await page.user.click(option);
  await waitFor(() => expect(screen.getByTestId(`input-item-name-${row}`)).toHaveValue(name));
  // The page then moves focus to the row's quantity; let it land before the next step.
  await waitFor(() => expect(screen.getByTestId(`input-transfer-quantity-${row}`)).toHaveFocus());
}

export async function typeQuantity(page: RenderedPage, row: number, quantity: string): Promise<void> {
  const input = screen.getByTestId(`input-transfer-quantity-${row}`);
  await page.user.clear(input);
  await page.user.type(input, quantity);
  // Leaving the cell applies the typed quantity (or +N / -N change in edit mode).
  await page.user.click(screen.getByTestId("input-transfer-notes"));
}

export async function typeRate(page: RenderedPage, row: number, rate: string): Promise<void> {
  // Replace the auto-filled rate in one edit: clearing it first would refill it from the source.
  await page.user.tripleClick(screen.getByTestId(`input-transfer-rate-${row}`));
  await page.user.keyboard(rate);
}

/** One full row: source, item, quantity. The rate fills from the source's average rate. */
export async function fillRow(
  page: RenderedPage,
  row: number,
  source: string,
  item: string,
  quantity: string
): Promise<void> {
  await chooseSource(page, row, source);
  await chooseItem(page, row, item);
  await typeQuantity(page, row, quantity);
}

export async function saveTransfer(page: RenderedPage): Promise<void> {
  await page.user.click(screen.getByTestId("button-save-transfer-voucher"));
}
