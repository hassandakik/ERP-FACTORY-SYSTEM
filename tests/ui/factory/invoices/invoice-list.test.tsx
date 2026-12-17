/**
 * Factory Invoices list: loadings grouped by customer under Loading / Verified /
 * Finalized tabs, with the summary metrics, group totals and remaining-bale
 * figures the screen shows, its search / column controls, and its load states.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { openInvoices, order, row } from "./invoiceListPage";

const metric = (label: string) => screen.getByText(label, { selector: "p" }).closest("div.rounded-xl") as HTMLElement;

describe("Factory invoices list", () => {
  it("shows the dashboard metrics for every loading in USD", async () => {
    openInvoices();
    await screen.findByTestId("row-group-3");
    expect(metric("Total orders")).toHaveTextContent("Total orders5");
    expect(metric("Total orders")).toHaveTextContent("1,580 bales · 70,400.5 kg");
    expect(metric("Total orders")).toHaveTextContent("Total value: $74,400.25");
    expect(metric("Loading")).toHaveTextContent("1,280 bales · 56,900.5 kg");
    expect(metric("Loading")).toHaveTextContent("Total value: $59,400.00");
    expect(metric("Verified")).toHaveTextContent("Total value: $5,000.00");
    expect(metric("Finalized")).toHaveTextContent("Total value: $10,000.25");
    expect(screen.getByText("Visible orders · USD")).toBeInTheDocument();
  });

  it("groups the Loading tab by customer with group totals, and expands a group", async () => {
    const page = openInvoices();
    const group = await screen.findByTestId("row-group-3");
    expect(screen.getByTestId("button-filter-loading")).toHaveTextContent("Loading (3)");
    expect(screen.getByTestId("button-filter-verified")).toHaveTextContent("Verified (1)");
    expect(screen.getByTestId("button-filter-finalized")).toHaveTextContent("Finalized (1)");
    expect(screen.getByTestId("button-filter-all")).toHaveTextContent("All (5)");

    // Atlas has two loadings: 300 + 520 bales, one 200 short of its proforma and one 20 over.
    const cells = within(group)
      .getAllByRole("cell")
      .map((cell) => cell.textContent?.trim());
    expect(cells).toEqual(expect.arrayContaining(["820", "36,900.5 kg", "200", "$41,000"]));
    expect(screen.getByTestId("text-group-customer-3")).toHaveTextContent("Atlas Traders2 loadings");
    expect(screen.queryByTestId("row-order-101")).toBeNull();

    // Beta has one loading: it shows as a plain row, its 460 bales exactly meet the target.
    expect(screen.getByTestId("text-customer-name-103")).toHaveTextContent("Beta Mills");
    expect(screen.getByTestId("text-remaining-103")).toHaveTextContent("Done");

    await page.user.click(group);
    expect(screen.getByTestId("text-remaining-101")).toHaveTextContent("200");
    expect(screen.getByTestId("text-remaining-102")).toHaveTextContent("+20");
    expect(screen.getByTestId("text-extras-102")).toHaveTextContent("$1,500.5$1,200 freight$300.5 other");
    expect(screen.getByTestId("text-grand-total-101")).toHaveTextContent("$15,000");
    expect(screen.getByTestId("text-weight-102")).toHaveTextContent("23,400.5 kg");
    expect(screen.getByTestId("text-order-date-101")).toHaveTextContent("20/08/2026");
    expect(screen.getByTestId("text-proforma-101")).toHaveTextContent("PF-ATLAS-1");

    await page.user.click(group);
    expect(screen.queryByTestId("row-order-101")).toBeNull();
  });

  it("switches tabs: verified includes pending verification, finalized shows the invoice", async () => {
    const page = openInvoices();
    await screen.findByTestId("row-group-3");
    await page.user.click(screen.getByTestId("button-filter-verified"));
    expect(within(row(104)).getByText("Verified")).toBeInTheDocument();
    expect(screen.getByTestId("text-order-date-104")).toHaveTextContent("01/09/2026");
    expect(screen.queryByTestId("row-group-3")).toBeNull();

    await page.user.click(screen.getByTestId("button-filter-finalized"));
    expect(within(row(105)).getByText("Finalized")).toBeInTheDocument();
    expect(screen.getByTestId("text-grand-total-105")).toHaveTextContent("$10,000.25");
    expect(screen.getByTestId("button-revert-order-105")).toBeInTheDocument();
    expect(screen.queryByTestId("button-delete-order-105")).toBeNull();
  });

  it("opens a loading for verification and a finalized invoice on its detail page", async () => {
    const page = openInvoices();
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("text-loading-number-103"));
    expect(page.path()).toBe("/factory/sales/pending-invoices/103/verify");

    await page.user.click(screen.getByTestId("button-filter-finalized"));
    await page.user.click(screen.getByRole("button", { name: "View details" }));
    expect(page.path()).toBe("/factory/sales/invoices/105");
  });

  it("searches across customer, container and destination and rescopes the counts", async () => {
    const page = openInvoices();
    await screen.findByTestId("row-group-3");
    await page.user.type(screen.getByTestId("input-invoice-search"), "mscu");
    await waitFor(() => expect(screen.getByTestId("button-filter-all")).toHaveTextContent("All (1)"));
    expect(screen.getByTestId("row-order-101")).toBeInTheDocument();
    expect(screen.queryByTestId("row-group-3")).toBeNull();
    expect(metric("Total orders")).toHaveTextContent("Total value: $15,000.00");

    await page.user.click(screen.getByTestId("button-invoice-more-filters"));
    await page.user.click(screen.getByTestId("button-reset-invoice-filters"));
    await waitFor(() => expect(screen.getByTestId("button-filter-all")).toHaveTextContent("All (5)"));
  });

  it("hides and restores optional columns from the Columns menu", async () => {
    const page = openInvoices();
    await screen.findByTestId("row-group-3");
    expect(screen.getByTestId("button-invoice-columns")).toHaveTextContent("Columns (14/14)");
    await page.user.click(screen.getByTestId("button-invoice-columns"));
    await page.user.click(await screen.findByTestId("checkbox-invoice-column-total"));
    expect(screen.queryByRole("columnheader", { name: "Total" })).toBeNull();
    expect(screen.getByTestId("button-invoice-columns")).toHaveTextContent("Columns (13/14)");
    await page.user.click(screen.getByTestId("button-invoice-show-all-columns"));
    expect(screen.getByRole("columnheader", { name: "Total" })).toBeInTheDocument();
  });

  it("asks the server for hidden loadings when Show hidden is on", async () => {
    const page = openInvoices();
    await screen.findByTestId("row-group-3");
    await page.user.click(screen.getByTestId("button-toggle-show-hidden"));
    await waitFor(() =>
      expect(
        page.api.calls.some((call) => call.url === "/api/factory/customer-orders?includeTripExtras=1&showHidden=1")
      ).toBe(true)
    );
    expect(screen.getByTestId("button-toggle-show-hidden")).toHaveTextContent("Showing hidden");
  });

  it("filters the list to one customer through the server", async () => {
    const page = openInvoices();
    await screen.findByTestId("row-group-3");
    await page.user.click(screen.getByRole("combobox", { name: "Customer" }));
    await page.user.click(await screen.findByRole("option", { name: "Beta Mills" }));
    await waitFor(() =>
      expect(
        page.api.calls.some((call) => call.url === "/api/factory/customer-orders?includeTripExtras=1&customerId=4")
      ).toBe(true)
    );
  });

  it("says when there are no invoices", async () => {
    openInvoices({ orders: [] });
    expect(await screen.findByTestId("text-no-orders")).toHaveTextContent("No invoices found");
    expect(screen.queryByText(/Loading analysis/)).toBeNull();
  });

  it("explains a failed load", async () => {
    openInvoices({ orders: (api) => api.get("/api/factory/customer-orders", respond(500, { message: "down" })) });
    expect(await screen.findByTestId("error-invoices-load")).toHaveTextContent(
      "Failed to load data. Please check your connection or try refreshing the page."
    );
  });

  it("hides USD totals and the proforma column from users without those cost fields", async () => {
    openInvoices({
      factoryAccess: {
        fullAccess: false,
        hasFactoryAccess: true,
        hiddenCostFields: ["hide_invoicing_totals_usd"],
        hideAllCosts: false,
        companyId: 1,
        pageKeys: [],
      },
      orders: [order({ id: 201, grandTotal: "900", totalQtyBales: 10 })],
    });
    await screen.findByTestId("row-order-201");
    expect(screen.queryByText("Visible orders · USD")).toBeNull();
    expect(screen.queryByText(/Total value/)).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Total" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Proforma" })).toBeNull();
    expect(screen.queryByTestId("button-change-loading-customer-201")).toBeNull();
  });
});
