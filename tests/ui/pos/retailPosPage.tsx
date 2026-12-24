/** Mount the Retail POS sale screen and drive it the way a cashier does. */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import RetailPOS from "@/pages/pos/RetailPOS";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { serveRetailPos, STORE } from "./retailPosFixtures";

export function openPos(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<RetailPOS />, {
    location: STORE,
    ...options,
    company: { companyType: "retail", ...options.company },
    api: (api) => {
      serveRetailPos(api);
      options.api?.(api);
    },
  });
}

/** Wait for the screen to hand focus back to the scan field, as it does after each pick or dialog. */
export async function scanFieldFocused(): Promise<void> {
  await waitFor(() => expect(screen.getByTestId("retail-pos-scan")).toHaveFocus());
}

export async function addToSale(page: RenderedPage, label: RegExp, times = 1): Promise<void> {
  const button = await screen.findByRole("button", { name: label });
  for (let i = 0; i < times; i += 1) {
    await page.user.click(button);
    // Every pick refocuses the scan field a moment later; one still pending would close the next menu.
    await scanFieldFocused();
  }
}

export async function chooseTender(page: RenderedPage, name: string): Promise<void> {
  await page.user.click(screen.getByRole("combobox", { name: "Payment account" }));
  await page.user.click(await screen.findByRole("option", { name }));
}

/** Wait for the server-priced total, then press Save. */
export async function saveSale(page: RenderedPage): Promise<void> {
  await waitFor(() => expect(screen.getByTestId("button-save-sale")).toBeEnabled());
  await page.user.click(screen.getByTestId("button-save-sale"));
}
