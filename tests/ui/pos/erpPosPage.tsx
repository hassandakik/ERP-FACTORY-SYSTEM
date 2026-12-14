/** Mount the ERP Point of Sale (client/src/pages/pos/POS.tsx) for one shop and drive it. */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import POS from "@/pages/pos/POS";
import { CurrencyToggle } from "@/components/CurrencyToggle";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const SHOP = { id: 7, code: "SH", name: "Market Shop", city: null, state: null, country: null };
export const OTHER_SHOP = { ...SHOP, id: 8, code: "S2", name: "Harbour Shop" };

export function inventoryRow(stockItemId: number, name: string, quantity: string, lastSellingPrice: string) {
  return {
    inventoryId: stockItemId,
    locationId: SHOP.id,
    stockItemId,
    quantity,
    averageRate: "10",
    totalValue: "0",
    lastSellingPrice,
    stockItemCode: `C${stockItemId}`,
    stockItemName: name,
    stockItemUom: "PCS",
    stockGroupId: null,
    stockGroupName: null,
    stockGroupCode: null,
  };
}

export const RICE = inventoryRow(1, "Rice 25kg", "40", "30");
export const SUGAR = inventoryRow(2, "Sugar 50kg", "12", "55");
export const CASH_LEDGER = { id: 31, name: "Shop Cash", code: "1000", accountType: "Cash", isPosCash: true };
export const CUSTOMER = { id: 61, name: "Ahmed Traders", code: "CU1", accountType: "Asset" };
export const BANK = { id: 41, name: "City Bank", code: "BK1", accountNumber: "001", currency: "USD" };

export function openErpPos(
  options: RenderPageOptions & { editVoucherId?: string; withCurrencyToggle?: boolean } = {}
): RenderedPage {
  const { editVoucherId, withCurrencyToggle, ...rest } = options;
  return renderPage(
    <>
      {withCurrencyToggle && <CurrencyToggle />}
      <POS editVoucherId={editVoucherId} />
    </>,
    {
      location: SHOP,
      ...rest,
      api: (api) => {
        api.get("/api/locations", [SHOP, OTHER_SHOP]);
        api.get("/api/locations/:id/inventory", [RICE, SUGAR]);
        api.get("/api/ledger-accounts", [CASH_LEDGER, CUSTOMER]);
        api.get("/api/bank-accounts", [BANK]);
        api.get("/api/pos/drafts", []);
        api.get("/api/pos/last-sold-prices", {});
        rest.api?.(api);
      },
    }
  );
}

/** Type into a line's item cell and pick the highlighted match with Enter. */
export async function pickItem(page: RenderedPage, line: number, search: string): Promise<void> {
  const cell = await screen.findByRole("combobox", { name: `Item, line ${line + 1}` });
  await page.user.click(cell);
  await page.user.type(cell, search);
  await waitFor(() => expect(screen.getByRole("listbox", { name: "Matching inventory items" })).toBeInTheDocument());
  await page.user.keyboard("{Enter}");
}

export async function setCell(page: RenderedPage, name: string, value: string): Promise<void> {
  const cell = screen.getByRole("spinbutton", { name });
  await page.user.clear(cell);
  await page.user.type(cell, value);
}
