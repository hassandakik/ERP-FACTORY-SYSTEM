/**
 * Page helpers for the Loading Dispatch screens: mount the real page under its
 * route with the loading, its trips and (for a trip) the scan history answered.
 */
import { screen, waitFor, within } from "@testing-library/react";
import FactoryLoadingDispatch from "@/pages/factory/loading-dispatch/FactoryLoadingDispatch";
import { ConfirmHost } from "@/components/ConfirmHost";
import { renderPage, type RenderPageOptions, type RenderedPage } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import {
  LIST_URL,
  ORDER_ID,
  ORDER_URL,
  TRIP_ID,
  TRIP_URL,
  dispatchList,
  emptyLifecycle,
  loadingOrder,
  openTrip,
  scanHistory,
} from "./loadingDispatchFixtures";

const PATH = "/factory/sales/loading/dispatch/:orderId/:dispatchId?";

export function answerLoading(api: FakeApi): void {
  api.get(LIST_URL, dispatchList());
  api.get(ORDER_URL, loadingOrder);
  api.get(TRIP_URL, openTrip);
  api.get(`${TRIP_URL}/scans`, scanHistory());
  api.get(`${TRIP_URL}/lifecycle`, emptyLifecycle);
}

export function openDispatch(options: RenderPageOptions & { trip?: number | null } = {}): RenderedPage {
  const { api, trip = null, route = "", ...rest } = options;
  return renderPage(
    <>
      <FactoryLoadingDispatch />
      <ConfirmHost />
    </>,
    {
      appMode: "factory",
      route: `/factory/sales/loading/dispatch/${ORDER_ID}${trip ? "/" + trip : ""}${route}`,
      path: PATH,
      ...rest,
      api: (fake) => {
        answerLoading(fake);
        api?.(fake);
      },
    }
  );
}

export function openTrip7(options: RenderPageOptions = {}): RenderedPage {
  return openDispatch({ ...options, trip: TRIP_ID });
}

/** The scan input on an open trip, once the trip has loaded. */
export async function scanInput(): Promise<HTMLInputElement> {
  return (await screen.findByTestId("input-dispatch-scan")) as HTMLInputElement;
}

export async function scan(page: RenderedPage, code: string): Promise<void> {
  const input = await scanInput();
  await page.user.type(input, code + "{Enter}");
}

export async function feedbackText(): Promise<string> {
  const box = await screen.findByTestId("dispatch-scan-feedback");
  return box.textContent ?? "";
}

export async function openTripOptions(page: RenderedPage): Promise<void> {
  await page.user.click(await screen.findByTestId("dispatch-toggle-trip-options"));
}

export async function dialogNamed(name: string | RegExp): Promise<HTMLElement> {
  return screen.findByRole("dialog", { name });
}

export function inDialog(dialog: HTMLElement) {
  return within(dialog);
}

export async function waitForSent(page: RenderedPage, method: "POST" | "PATCH" | "DELETE", url: string) {
  await waitFor(() => expect(page.sent(method, url)).toHaveLength(1));
  return page.sent(method, url)[0];
}
