/**
 * Page-object helpers for the Stock Transfer Order screen
 * (client/src/pages/stock-transfer-order/StockTransferOrder.tsx at /stock-transfer-order).
 */
import { afterEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { ConfirmHost } from "@/components/ConfirmHost";
import StockTransferOrder from "@/pages/stock-transfer-order/StockTransferOrder.tsx";
import type { StockTransferCharge } from "@/pages/stock-transfer-order/stockTransferCharges";
import type { OrderItem } from "@/pages/stock-transfer-order/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import {
  EDIT_VOUCHER_ID,
  EXISTING_TRANSFER,
  LOCATIONS,
  REVISIONS,
  STOCK_ITEMS,
  SUMMARY,
  TRANSFER_ID,
} from "./stoFixtures";

export const SOURCES_KEY = "stockTransferOrder_selectedLocations";
export const DRAFT_KEY = "stockTransferOrder_autosave_draft";

afterEach(() => {
  // The editor reads `?edit=` from the real window location, not the router.
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
});

export interface OpenOrderOptions extends Omit<RenderPageOptions, "api"> {
  /** Source locations remembered from the last visit. */
  sources?: number[];
  /** An autosaved draft left from the last visit. */
  draft?: {
    destinationLocationId?: number | null;
    orderItems?: OrderItem[];
    charges?: StockTransferCharge[];
    transferDate?: string;
    isOptional?: boolean;
  };
  /** Open an existing transfer voucher in edit mode. */
  edit?: boolean;
  api?: (api: FakeApi) => void;
  /** Render inside the Vouchers page (section header, "Normal View" callback). */
  onSwitchToNormalView?: () => void;
}

export function openOrder(options: OpenOrderOptions = {}): RenderedPage {
  const { sources = [], draft, edit = false, api, onSwitchToNormalView, ...rest } = options;
  if (edit) window.history.replaceState(null, "", `/stock-transfer-order?edit=${EDIT_VOUCHER_ID}`);
  return renderPage(
    <>
      <StockTransferOrder onSwitchToNormalView={onSwitchToNormalView} />
      <ConfirmHost />
    </>,
    {
      route: edit ? `/stock-transfer-order?edit=${EDIT_VOUCHER_ID}` : "/stock-transfer-order",
      ...rest,
      api: (fake) => {
        // The harness clears storage before this runs and mounts the screen after it.
        window.localStorage.setItem(SOURCES_KEY, JSON.stringify(sources));
        if (draft) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
        fake.get("/api/locations", LOCATIONS);
        fake.get("/api/stock-items/light", STOCK_ITEMS);
        fake.get("/api/location-summary", SUMMARY);
        if (edit) {
          fake.get(`/api/vouchers/${EDIT_VOUCHER_ID}`, {
            optional: false,
            voucherDate: "2026-11-15",
            description: "Voucher description",
          });
          fake.get("/api/stock-transfers", [EXISTING_TRANSFER]);
          fake.get(`/api/stock-transfers/${TRANSFER_ID}/revisions`, REVISIONS);
        }
        api?.(fake);
      },
    }
  );
}

/** Wait for the matrix and open a stock group's rows. */
export async function expandGroup(page: RenderedPage, groupName: string): Promise<void> {
  const groupCell = await screen.findByText(groupName);
  await page.user.click(groupCell);
}

/** Click a matrix cell, type a quantity in the picker and add it. */
export async function addFromMatrix(page: RenderedPage, itemId: number, locationId: number, quantity: string) {
  await page.user.click(await screen.findByTestId(`cell-item-${itemId}-loc-${locationId}`));
  const dialog = await screen.findByRole("dialog", { name: "Add to Order" });
  await page.user.type(within(dialog).getByLabelText(/Quantity/), quantity);
  await page.user.click(within(dialog).getByTestId("button-confirm-add"));
}

export async function chooseDestination(page: RenderedPage, name: string): Promise<void> {
  await page.user.click(screen.getByTestId("select-destination"));
  await page.user.click(await screen.findByRole("option", { name }));
}

export function orderRows(): string[] {
  return screen.queryAllByTestId(/^order-item-\d+$/).map((row) => row.textContent ?? "");
}

export async function waitForOrderRows(count: number): Promise<void> {
  await waitFor(() => expect(orderRows()).toHaveLength(count));
}

/** Clicks Save (the voucher action bar's process button). */
export async function processOrder(page: RenderedPage): Promise<void> {
  await page.user.click(screen.getByTestId("button-process-order"));
}

/** The visible toast text (title + description), for assertions. */
export async function findToast(text: string | RegExp): Promise<HTMLElement> {
  return screen.findByText(text);
}
