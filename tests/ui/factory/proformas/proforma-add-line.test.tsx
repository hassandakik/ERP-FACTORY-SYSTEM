/**
 * Add Line to a proforma (Sales → Proformas → add line): pick a stock item,
 * set quantity and price, and post the exact line, by hand or by autosave.
 */
import React from "react";
import { act, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import ProformaAddLine from "@/pages/factory/proforma-add-line/ProformaAddLine";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const ITEMS = [
  { id: 1, code: "A1", name: "Alpha Bales", weightPerBaleKg: "50", salePrice: "40", stockGroup: { name: "Cotton" } },
  { id: 2, code: "B2", name: "Beta Bales", weightPerBaleKg: null, salePrice: null, stockGroup: { name: "Synthetic" } },
  { id: 3, code: "C3", name: "Cord Bales", weightPerBaleKg: "0", salePrice: "12.5", stockGroup: null },
];
const LINES_URL = "/api/factory/customer-proforma-lines";

function openAddLine(options: RenderPageOptions = {}) {
  const search = "?customerId=5&proformaName=Summer%20Pricing";
  // The page reads its customer and proforma name from the browser address.
  window.history.replaceState(null, "", "/factory/sales/proformas/11/add-line" + search);
  return renderPage(<ProformaAddLine />, {
    route: "/factory/sales/proformas/11/add-line" + search,
    path: "/factory/sales/proformas/:proformaId/add-line",
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get("/api/stock-items/light", ITEMS);
      api.get("/api/factory/bale-products", [{ code: "B2", articleCode: null, weightPerBaleKg: "60.5" }]);
      api.get("/api/factory/customer-proformas", [
        {
          id: 11,
          name: "Summer Pricing",
          customerId: 5,
          lines: [{ id: 1, articleCode: "C3", quantity: 1, pricePerBale: "1" }],
        },
      ]);
      api.post(LINES_URL, { id: 900 });
      options.api?.(api);
    },
  });
}

afterEach(() => vi.useRealTimers());

describe("Proforma add line", () => {
  it("lists the catalogue with weights and prices, marking items already on the proforma", async () => {
    openAddLine();
    expect(await screen.findByTestId("button-item-1")).toHaveTextContent("Alpha BalesA150 kg/bale$40.00Cotton");
    expect(screen.getByRole("heading", { name: "Summer Pricing" })).toBeInTheDocument();
    // B2's weight comes from its bale product, marked with *.
    await waitFor(() => expect(screen.getByTestId("button-item-2")).toHaveTextContent("60.5 kg/bale *"));
    await waitFor(() => expect(screen.getByTestId("button-item-3")).toBeDisabled());
    expect(screen.getByText("3 items")).toBeInTheDocument();
  });

  it("filters by group and search", async () => {
    const page = openAddLine();
    await screen.findByTestId("button-item-1");
    await page.user.click(screen.getByTestId("button-group-Synthetic"));
    expect(screen.queryByTestId("button-item-1")).toBeNull();
    expect(screen.getByTestId("button-item-2")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-group-all"));
    await page.user.type(screen.getByTestId("input-search"), "zzz");
    expect(screen.getByText("No items found")).toBeInTheDocument();
    expect(screen.getByText('0 items matching "zzz"')).toBeInTheDocument();
  });

  it("adds the chosen item with its sale price and weight", async () => {
    const page = openAddLine();
    await page.user.click(await screen.findByTestId("button-item-1"));
    expect(screen.getByTestId("input-price")).toHaveValue("40.00");
    await page.user.clear(screen.getByTestId("input-qty"));
    await page.user.type(screen.getByTestId("input-qty"), "7");
    await page.user.click(screen.getByTestId("button-add-line"));

    await waitFor(() => expect(page.sent("POST", LINES_URL)).toHaveLength(1));
    expect(page.sent("POST", LINES_URL)[0]).toEqual({
      proformaId: 11,
      articleCode: "A1",
      productName: "Alpha Bales",
      quantity: 7,
      pricePerBale: "40.00",
      weightPerBaleKg: "50",
    });
    expect(await screen.findByText("Alpha Bales added to proforma")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("button-item-1")).toBeDisabled());
  });

  it("adds with Enter, using the bale product's weight", async () => {
    const page = openAddLine();
    await waitFor(() => expect(screen.getByTestId("button-item-2")).toHaveTextContent("60.5 kg/bale *"));
    await page.user.click(screen.getByTestId("button-item-2"));
    expect(screen.getByText("60.5 kg/bale (from product)")).toBeInTheDocument();
    // No price yet: nothing can be added.
    expect(screen.getByTestId("button-add-line")).toBeDisabled();
    await page.user.type(screen.getByTestId("input-qty"), "{Enter}");
    expect(page.writes()).toEqual([]);
    await page.user.type(screen.getByTestId("input-price"), "33{Enter}");
    await waitFor(() =>
      expect(page.sent("POST", LINES_URL)).toEqual([
        {
          proformaId: 11,
          articleCode: "B2",
          productName: "Beta Bales",
          quantity: 1,
          pricePerBale: "33",
          weightPerBaleKg: "60.5",
        },
      ])
    );
  });

  it("shows why a line was refused and keeps the selection", async () => {
    const page = openAddLine({ api: (api) => api.post(LINES_URL, respond(409, { message: "Already on proforma" })) });
    await page.user.click(await screen.findByTestId("button-item-1"));
    await page.user.click(screen.getByTestId("button-add-line"));
    expect(await screen.findByText("Already on proforma")).toBeInTheDocument();
    expect(screen.getByTestId("input-price")).toHaveValue("40.00");
    await page.user.click(screen.getByTestId("button-deselect"));
    expect(screen.queryByTestId("input-price")).toBeNull();
    await page.user.click(screen.getByTestId("button-item-1"));
    await page.user.click(screen.getByTestId("button-item-1"));
    expect(screen.queryByTestId("input-price")).toBeNull();
  });

  it("adds automatically once autosave is on", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const page = openAddLine();
    await page.user.click(await screen.findByTestId("button-autosave-toggle"));
    expect(window.localStorage.getItem("proforma-autosave-enabled")).toBe("true");
    await page.user.click(screen.getByTestId("button-item-1"));
    expect(screen.getByText("Auto-adding…")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await act(async () => {
      vi.advanceTimersByTime(1600);
    });
    await waitFor(() => expect(page.sent("POST", LINES_URL)).toHaveLength(1));
    expect(page.sent("POST", LINES_URL)[0]).toMatchObject({ articleCode: "A1", quantity: 1, pricePerBale: "40.00" });

    await page.user.click(screen.getByTestId("button-autosave-toggle"));
    expect(window.localStorage.getItem("proforma-autosave-enabled")).toBe("false");
  });

  it("offers to try again when the catalogue cannot load", async () => {
    const page = openAddLine({ api: (api) => api.get("/api/stock-items/light", respond(500, { message: "down" })) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 6000 });
    page.api.get("/api/stock-items/light", ITEMS);
    await page.user.click(retry);
    expect(await screen.findByTestId("button-item-1")).toBeInTheDocument();
  });

  it("returns to the customer's proformas", async () => {
    const page = openAddLine();
    await page.user.click(await screen.findByTestId("button-done"));
    expect(page.path()).toBe("/factory/invoicing?tab=proformas&customerId=5");
  });
});
