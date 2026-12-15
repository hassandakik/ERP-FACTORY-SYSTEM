/**
 * Factory Net Position (financial hub): what we have less what we owe, the
 * account sections, the stock valuation switch (saved as a user preference),
 * stepping back through dates, and the failed states.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import FactoryNetPositionDetails from "@/pages/factory/factorynetposition/FactoryNetPositionDetails";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const URL = "/api/factory/net-position";
const DATA = {
  companyId: 1,
  asOf: "2026-12-04",
  businessToday: "2026-12-04",
  historyCompleteness: "current",
  forUsTotal: 15250.5,
  onUsTotal: 4000,
  netPosition: 11250.5,
  netPositionLabel: "In Profit",
  forUs: {
    total: 15250.5,
    breakdown: [{ name: "Stock in Hand", value: 12000 }],
    accounts: [
      { id: 1, name: "Main Cash", code: "CASH", value: 3250.5, category: "Cash" },
      { name: "Stock in Hand", code: "INVENTORY", value: 12000, category: "Stock" },
    ],
  },
  onUs: {
    total: 4000,
    breakdown: [{ name: "Suppliers", value: 4000 }],
    accounts: [{ id: 9, name: "Cotton Supplier", code: "SUPPLIER", value: 4000, category: "Suppliers" }],
  },
  supplierLiabilities: 4000,
  inventoryValue: 12000,
  rawMaterialValue: 0,
  ledgerAssets: 3250.5,
  ledgerLiabilities: 0,
};

function openNet(options: RenderPageOptions = {}) {
  return renderPage(<FactoryNetPositionDetails />, {
    route: "/factory/net-position-details",
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get(URL, DATA);
      api.get("/api/user-preferences", {});
      api.put("/api/user-preferences", {});
      options.api?.(api);
    },
  });
}

function custom() {
  return within(screen.getByTestId("card-custom-net-position"));
}

describe("Factory net position", () => {
  it("shows what we have less what we owe, by account", async () => {
    const page = openNet();
    const formula = await screen.findByTestId("card-formula");
    await waitFor(() =>
      expect(formula).toHaveTextContent("What We Have$ 15,250.50What We Owe$ 4,000Net Position$ 11,250.50In Profit")
    );
    expect(screen.getByTestId("text-inventory-valuation-mode")).toHaveTextContent(
      "Stock in Hand valued at Cost · Balance on Table stays at Cost"
    );
    expect(screen.getByTestId("card-assets")).toHaveTextContent(
      "What We Have2 asset accounts$ 15,250.50Stock1$ 12,000Stock in Hand$ 12,000Cash1$ 3,250.50Main Cash$ 3,250.50Total Assets$ 15,250.50"
    );
    expect(screen.getByTestId("card-liabilities")).toHaveTextContent(
      "What We Owe1 liability accounts$ 4,000Suppliers1$ 4,000Cotton Supplier$ 4,000Total Liabilities$ 4,000"
    );
    expect(Object.fromEntries(page.api.callsTo("GET", URL)[0].query)).toEqual({ valuationMode: "cost" });
    expect(page.writes()).toEqual([]);
  });

  it("works out an adjusted subtotal with accounts hidden, without touching the real figure", async () => {
    const page = openNet();
    await screen.findByTestId("card-custom-net-position");
    const cash = defined(
      custom()
        .getAllByTestId(/^button-toggle-/)
        .find((button) => button.textContent?.includes("Main Cash")),
      "...n.textContent?.includes('Main Cash'))"
    );
    await page.user.click(cash);
    expect(screen.getByTestId("card-custom-net-position")).toHaveTextContent("$ 8,000");
    expect(custom().getAllByText("Visible subtotal")[0].parentElement).toHaveTextContent("Visible subtotal$ 12,000");
    expect(screen.getByTestId("card-formula")).toHaveTextContent("Net Position$ 11,250.50");
    await page.user.click(custom().getByTestId("button-show-all-accounts"));
    expect(custom().getAllByText("Visible subtotal")[0].parentElement).toHaveTextContent("Visible subtotal$ 15,250.50");
    await page.user.click(custom().getByTestId("button-hide-all-accounts"));
    for (const subtotal of custom().getAllByText("Visible subtotal")) {
      expect(subtotal.parentElement).toHaveTextContent("Visible subtotal$ 0");
    }
    expect(custom().getByTestId("button-hide-all-accounts")).toBeDisabled();
    expect(screen.getByTestId("card-formula")).toHaveTextContent("Net Position$ 11,250.50");
    await page.user.click(custom().getByTestId("button-show-all-accounts"));
    expect(custom().getAllByText("Visible subtotal")[0].parentElement).toHaveTextContent("Visible subtotal$ 15,250.50");
    expect(page.writes()).toEqual([]);
  });

  it("values stock at selling price once the user's preference is saved", async () => {
    let mode = "cost";
    const page = openNet({
      api: (api) => {
        api.get("/api/user-preferences", () => ({ factoryNetPositionValuationMode: mode }));
        api.put("/api/user-preferences", ({ body }) => {
          mode = (body as { factoryNetPositionValuationMode: string }).factoryNetPositionValuationMode;
          return {};
        });
      },
    });
    await screen.findByTestId("card-formula");
    await page.user.click(screen.getByTestId("button-valuation-selling"));
    await waitFor(() =>
      expect(page.sent("PUT", "/api/user-preferences")).toEqual([{ factoryNetPositionValuationMode: "selling" }])
    );
    expect(await screen.findByText(/Stock in Hand valued at Selling/)).toBeInTheDocument();
    await waitFor(() =>
      expect(
        defined(page.api.callsTo("GET", URL).at(-1), "page.api.callsTo('GET', URL).at(-1)").query.get("valuationMode")
      ).toBe("selling")
    );
  });

  it("steps back a day, warns about partial history and returns to today", async () => {
    const page = openNet({
      api: (api) =>
        api.get(URL, ({ query }) =>
          query.get("asOf")
            ? {
                ...DATA,
                asOf: query.get("asOf"),
                historyCompleteness: "partial",
                historyWarnings: ["Stock before 1 Dec is estimated", "FX rates missing for 2 days"],
              }
            : DATA
        ),
    });
    await screen.findByTestId("card-formula");
    expect(screen.getByTestId("button-date-next")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-date-prev"));
    await waitFor(() =>
      expect(
        defined(page.api.callsTo("GET", URL).at(-1), "page.api.callsTo('GET', URL).at(-1)").query.get("asOf")
      ).toBe("2026-12-03")
    );
    const warning = await screen.findByTestId("historical-data-warning");
    expect(warning).toHaveTextContent("Stock before 1 Dec is estimated");
    expect(warning).toHaveTextContent("Historical data limitations (1)");
    await page.user.click(screen.getByTestId("button-date-next"));
    await waitFor(() => expect(screen.queryByTestId("historical-data-warning")).not.toBeInTheDocument());
    expect(screen.queryByTestId("button-date-today")).not.toBeInTheDocument();
  });

  it("shows the server's reason when a snapshot fails and goes back to today", async () => {
    const page = openNet({
      api: (api) =>
        api.get(URL, ({ query }) =>
          query.get("asOf") ? respond(500, { message: "Snapshot could not be built" }) : DATA
        ),
    });
    await screen.findByTestId("card-formula");
    await page.user.click(screen.getByTestId("button-date-prev"));
    expect(await screen.findByText("Snapshot could not be built")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-error-back-today"));
    expect(await screen.findByTestId("card-formula")).toBeInTheDocument();
  });

  it("retries after a failed load and shows a loss", async () => {
    let fail = true;
    const page = openNet({
      api: (api) =>
        api.get(URL, () =>
          fail
            ? respond(500, { message: "Ledger offline" })
            : { ...DATA, forUsTotal: 1000, netPosition: -3000, netPositionLabel: "In Loss" }
        ),
    });
    expect(await screen.findByText("Ledger offline")).toBeInTheDocument();
    fail = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("card-formula")).toHaveTextContent("Net Position$ -3,000In Loss");
  });
});
