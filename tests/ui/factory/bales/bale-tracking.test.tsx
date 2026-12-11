/**
 * Bale Tracking (developers only): a reference typed + Enter (or Search)
 * looks the bale up and shows whether it is in stock, reserved for a dispatch
 * or sold, with links to its batch and invoice; unknown references say so.
 */
import { screen, waitFor } from "@testing-library/react";
import FactoryBaleTracking from "@/pages/factory/bale-tracking/FactoryBaleTracking";
import type { BaleSearchResult } from "@/pages/factory/bale-tracking/FactoryBaleTrackingDetailsCard";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const SEARCH = "/api/factory/bale-search";

const dispatch: NonNullable<BaleSearchResult["dispatch"]> = {
  scanId: 1,
  batchId: 31,
  batchNumber: "DB-0031",
  batchStatus: "CLOSED",
  truckRideId: 4,
  rideNumber: 7,
  truckPlate: "ABZ 1234",
  driverName: "John Driver",
  rideStatus: "DELIVERED",
  customerId: 5,
  customerName: "Acme Imports",
  proformaName: "PF-9",
  articleCode: "HMD-101",
  productName: "LADY DRESS",
  weightKg: "45.125",
  amount: "1250.5",
  currency: "USD",
  scannedAt: "2026-11-02T10:00:00Z",
  invoiceNumber: "INV-88",
  orderId: 88,
};

function open(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(<FactoryBaleTracking />, {
    appMode: "factory",
    route: "/factory/bale-tracking",
    axe: FACTORY_AXE,
    user: { role: "Developer" },
    ...rest,
    api,
  });
}

describe("Bale tracking", () => {
  it("shows an in-stock bale found with Enter", async () => {
    const page = open({
      api: (api) =>
        api.get(SEARCH, {
          bale: {
            referenceNumber: "REF-1",
            articleCode: "HMD-101",
            productName: "LADY DRESS",
            weightKg: "45.5",
            status: "IN_STOCK",
          },
          status: "IN_STOCK",
          dispatch: null,
        }),
    });
    await page.user.type(await screen.findByTestId("input-bale-search"), "  REF-1 {Enter}");
    expect(await screen.findByTestId("badge-bale-status")).toHaveTextContent("In Stock");
    expect(page.api.callsTo("GET", SEARCH)[0].query.get("q")).toBe("REF-1");
    expect(screen.getByTestId("text-bale-reference")).toHaveTextContent("REF-1");
    expect(screen.getByTestId("text-bale-weight")).toHaveTextContent("45.5 kg");
    expect(screen.getByTestId("text-bale-article")).toHaveTextContent("HMD-101");
    expect(
      screen.getByText("This bale is currently in stock and has not been assigned to any dispatch batch.")
    ).toBeInTheDocument();
  });

  it("shows a sold bale's dispatch and opens its invoice and batch", async () => {
    const page = open({ api: (api) => api.get(SEARCH, { bale: null, status: "SOLD", dispatch }) });
    await page.user.type(await screen.findByTestId("input-bale-search"), "DB-0031");
    await page.user.click(screen.getByTestId("button-search-bale"));
    expect(await screen.findByTestId("badge-bale-status")).toHaveTextContent("Sold");
    expect(screen.getByTestId("text-bale-weight")).toHaveTextContent("45.125 kg");
    expect(screen.getByTestId("text-dispatch-customer")).toHaveTextContent("Acme Imports");
    expect(screen.getByText("USD 1,250.5")).toBeInTheDocument();
    expect(screen.getByText("#7")).toBeInTheDocument();
    expect(screen.getByText("ABZ 1234")).toBeInTheDocument();
    expect(screen.getByTestId("text-invoice-number")).toHaveTextContent("INV-88");
    await page.user.click(screen.getByTestId("button-view-invoice"));
    expect(page.path()).toBe("/factory/sales/invoices/88");
    await page.user.click(screen.getByTestId("link-batch"));
    expect(page.path()).toBe("/factory/dispatch-batches/31");
    await page.user.click(screen.getByTestId("button-view-batch"));
    expect(page.path()).toBe("/factory/dispatch-batches/31");
  });

  it("says when a reference is not found", async () => {
    const page = open({ api: (api) => api.get(SEARCH, respond(404, { message: "No bale with that reference" })) });
    expect(screen.getByTestId("button-search-bale")).toBeDisabled();
    await page.user.type(await screen.findByTestId("input-bale-search"), "NOPE{Enter}");
    expect(await screen.findByText("No bale with that reference")).toBeInTheDocument();
    expect(screen.getByText("NOPE").parentElement).toHaveTextContent("Bale NOPE was not found.");
  });

  it("refuses users who are not developers", async () => {
    const page = open({ user: { role: "Admin" } });
    expect(await screen.findByText("You do not have access to this page.")).toBeInTheDocument();
    expect(screen.queryByTestId("input-bale-search")).not.toBeInTheDocument();
    await waitFor(() => expect(page.api.callsTo("GET", SEARCH)).toEqual([]));
  });
});
