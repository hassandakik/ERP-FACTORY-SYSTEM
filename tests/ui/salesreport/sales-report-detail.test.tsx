/**
 * Sales Report detail: the sold lines for a period, grouped by item and then
 * location, or by sale. Checks the money on screen — sales, cost, cost profit,
 * Hassan's (configured) price and profit — and the gain/loss and credit filters.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import SalesReportDetail from "@/pages/salesreportdetail/SalesReportDetail";
import { SALES } from "./salesReportFixtures";

const PERIOD = "startDate=2026-11-28&endDate=2026-11-28";

function open(query = PERIOD, api: RenderPageOptions["api"] = (a) => a.get("/api/sales-report", SALES)) {
  const route = `/sales-report/detail?${query}`;
  window.history.replaceState(null, "", route);
  return renderPage(<SalesReportDetail />, { route, role: "Admin", company: { partnerName: "Hassan" }, api });
}
const kpi = (label: string) => screen.getByText(label, { selector: "div" }).nextSibling;

describe("Sales Report detail by item", () => {
  it("totals the period: sales, cost, cost profit and Hassan's profit", async () => {
    const page = open();
    expect(await screen.findByTestId("row-item-101")).toHaveTextContent("Linen Shirt2 locs5$ 30$ 53$ 23$ 45$ 8$ 40");
    expect(screen.getByTestId("text-page-title")).toHaveTextContent("Sales Details — 2026-11-28");
    expect(kpi("Total Qty")).toHaveTextContent("6");
    expect(kpi("Total Sales")).toHaveTextContent("$ 335");
    expect(kpi("Cost Total")).toHaveTextContent("$ 210");
    expect(kpi("Cost Profit")).toHaveTextContent("$ 125");
    expect(kpi("Hassan's Total")).toHaveTextContent("$ 305");
    // +10 on Downtown shirts, -10 on jeans, +30 on Airport shirts.
    expect(kpi("Hassan's Profit")).toHaveTextContent("$ 30");
    expect(screen.getByText("Total (2 items)").closest("tr")).toHaveTextContent("6$ 35$ 55.83$ 20.83$ 50.83$ 5$ 30");
    const request = page.api.callsTo("GET", "/api/sales-report")[0].query;
    expect(request.get("startDate")).toBe("2026-11-28");
    expect(request.get("endDate")).toBe("2026-11-28");
  });

  it("expands an item into its locations", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("row-item-101"));
    expect(screen.getByTestId("row-loc-101-6")).toHaveTextContent("Airport Kiosk1 sale3$ 30$ 55$ 25$ 45$ 10$ 30");
    expect(screen.getByTestId("row-loc-101-5")).toHaveTextContent("Downtown Store1 sale2$ 30$ 50$ 20$ 45$ 5$ 10");
    await page.user.click(screen.getByTestId("row-item-101"));
    expect(screen.queryByTestId("row-loc-101-6")).toBeNull();
  });

  it("filters to losing lines against Hassan's price, then gaining lines", async () => {
    const page = open();
    await screen.findByTestId("row-item-101");
    await page.user.click(screen.getByTestId("button-filter-losing"));
    expect(screen.queryByTestId("row-item-101")).toBeNull();
    expect(screen.getByTestId("row-item-102")).toHaveTextContent("Slim Jeans");
    expect(kpi("Total Sales")).toHaveTextContent("$ 70");
    // Losses are shown unsigned; only the red colour marks them (reported in the PR).
    expect(kpi("Hassan's Profit")).toHaveTextContent("$ 10");
    expect(kpi("Hassan's Profit")).toHaveClass("text-destructive-soft-foreground");
    await page.user.click(screen.getByTestId("button-filter-gaining"));
    expect(screen.queryByTestId("row-item-102")).toBeNull();
    expect(kpi("Total Sales")).toHaveTextContent("$ 265");
  });

  it("shows only the credit sales the report row was opened from", async () => {
    open(`${PERIOD}&isCreditSale=true`);
    await screen.findByTestId("row-item-101");
    expect(kpi("Total Qty")).toHaveTextContent("3");
    expect(kpi("Total Sales")).toHaveTextContent("$ 165");
    expect(screen.queryByTestId("row-item-102")).toBeNull();
  });

  it("passes the location and item filters to the server", async () => {
    const page = open(`${PERIOD}&locationId=5&stockItemId=101&stockGroupId=all`);
    await screen.findByTestId("row-item-101");
    const request = page.api.callsTo("GET", "/api/sales-report")[0].query;
    expect(request.get("locationId")).toBe("5");
    expect(request.get("stockItemId")).toBe("101");
    expect(request.has("stockGroupId")).toBe(false);
  });

  it("narrows to the report's search term", async () => {
    open(`${PERIOD}&searchTerm=jeans`);
    expect(await screen.findByTestId("row-item-102")).toBeInTheDocument();
    expect(screen.queryByTestId("row-item-101")).toBeNull();
  });
});

describe("Sales Report detail by sale", () => {
  it("groups lines by sale with each sale's totals", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-view-by-sale"));
    expect(screen.getByTestId("row-voucher-41")).toHaveTextContent("Downtown Store3—$ 56.67$ 16.67—$ 0$ 0");
    expect(screen.getByTestId("row-voucher-42")).toHaveTextContent("Airport Kiosk3—$ 55$ 25—$ 10$ 30");
    expect(screen.getByText("Total (2 sales)")).toBeInTheDocument();
  });

  it("opens Stock Query item links in a new tab on desktop and mobile", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-view-by-sale"));
    await page.user.click(screen.getByTestId("row-voucher-41"));
    const desktop = within(screen.getByTestId("row-vitem-1")).getByRole("link", { name: "Linen Shirt" });
    expect(desktop).toHaveAttribute("href", "/stock-query/101");
    const links = screen.getAllByRole("link", { name: "Linen Shirt", hidden: true });
    expect(links).toHaveLength(2);
    expect(links.every((link) => link.getAttribute("href") === "/stock-query/101")).toBe(true);
    for (const link of links) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it("does not link another company's stock item in the all-company MHD report", async () => {
    const page = open(`${PERIOD}&allCompanies=true`, (a) =>
      a.get("/api/dashboard/sales-report-all", [{ ...SALES[0], companyId: 2 }])
    );
    await page.user.click(await screen.findByTestId("button-view-by-sale"));
    await page.user.click(screen.getByTestId("row-voucher-41"));
    expect(screen.getByTestId("row-vitem-1")).toHaveTextContent("Linen Shirt");
    expect(within(screen.getByTestId("row-vitem-1")).queryByRole("link")).toBeNull();
  });

  it("expands a sale into its lines, and Expand All / Collapse All toggles every sale", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-view-by-sale"));
    await page.user.click(screen.getByTestId("row-voucher-41"));
    expect(screen.getByTestId("row-vitem-1")).toHaveTextContent("Linen Shirt");
    expect(screen.getByTestId("row-vitem-2")).toHaveTextContent("Slim Jeans");
    expect(screen.queryByTestId("row-vitem-3")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Expand All" }));
    expect(screen.getByTestId("row-vitem-3")).toHaveTextContent("Linen Shirt");
    await page.user.click(screen.getByRole("button", { name: "Collapse All" }));
    expect(screen.queryByTestId(/^row-vitem-/)).toBeNull();
  });

  it("opens and closes a sale's lines from its card on a phone", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-view-by-sale"));
    const card = screen.getByTestId("card-voucher-41");
    expect(card).toHaveTextContent("Downtown Store");
    expect(screen.queryAllByRole("link", { name: "Slim Jeans", hidden: true })).toHaveLength(0);
    await page.user.click(card);
    // The desktop row and the card share one expanded state.
    expect(screen.getByTestId("row-vitem-2")).toHaveTextContent("Slim Jeans");
    expect(screen.getAllByRole("link", { name: "Slim Jeans", hidden: true })).toHaveLength(2);
    await page.user.click(card);
    expect(screen.queryByTestId("row-vitem-2")).toBeNull();
    expect(screen.queryAllByRole("link", { name: "Slim Jeans", hidden: true })).toHaveLength(0);
  });

  it("expands and collapses every item at once", async () => {
    const page = open();
    await screen.findByTestId("row-item-101");
    await page.user.click(screen.getByRole("button", { name: "Expand All" }));
    expect(screen.getByTestId("row-loc-101-5")).toBeInTheDocument();
    expect(screen.getByTestId("row-loc-102-5")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Collapse All" }));
    expect(screen.queryByTestId(/^row-loc-/)).toBeNull();
  });

  it("hides and shows columns", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-view-by-sale"));
    await page.user.click(screen.getByTestId("button-toggle-columns"));
    const hassanPrice = await screen.findByRole("checkbox", { name: "Hassan's Price" });
    expect(screen.getByRole("checkbox", { name: "Cost Profit" })).not.toBeChecked();
    await page.user.click(hassanPrice);
    const table = screen.getByRole("table");
    expect(within(table).queryByRole("columnheader", { name: "Hassan's Price" })).toBeNull();
    await page.user.click(screen.getByTestId("button-show-all-columns"));
    expect(within(table).getByRole("columnheader", { name: "Cost Profit" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Hassan's Price" })).toBeInTheDocument();
  });
});

describe("Sales Report detail states", () => {
  it("asks for a period when opened without one and fetches nothing", async () => {
    const page = open("");
    expect(await screen.findByText("Select a period from the Sales Report")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/sales-report")).toHaveLength(0);
  });

  it("says when the period has no sales", async () => {
    open(PERIOD, (a) => a.get("/api/sales-report", []));
    expect(await screen.findByText("No sales data found for this period.")).toBeInTheDocument();
  });

  it("reports a load error and retries", async () => {
    let calls = 0;
    const page = open(PERIOD, (a) =>
      a.get("/api/sales-report", () => (calls++ === 0 ? respond(500, { message: "Report service down" }) : SALES))
    );
    expect(await screen.findByText("Could not load sales details")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-item-101")).toBeInTheDocument();
  });

  it("reads all companies' sales from the dashboard report", async () => {
    const page = open(`${PERIOD}&allCompanies=true&companyFilter=2`, (a) =>
      a.get("/api/dashboard/sales-report-all", SALES)
    );
    await screen.findByTestId("row-item-101");
    expect(page.api.callsTo("GET", "/api/dashboard/sales-report-all")[0].query.get("companyFilter")).toBe("2");
  });

  it("scopes an all-companies drill-down to the stock group by name", async () => {
    const page = open(`${PERIOD}&allCompanies=true&stockGroupId=7&stockGroupName=Shirts`, (a) =>
      a.get("/api/dashboard/sales-report-all", SALES)
    );
    await screen.findByTestId("row-item-101");
    const request = page.api.callsTo("GET", "/api/dashboard/sales-report-all")[0].query;
    expect(request.get("stockGroupName")).toBe("Shirts");
    expect(request.get("stockGroupId")).toBe("7");
  });

  it("does not send a stock group name for the current company's report", async () => {
    const page = open(`${PERIOD}&stockGroupId=7&stockGroupName=Shirts`);
    await screen.findByTestId("row-item-101");
    expect(page.api.callsTo("GET", "/api/sales-report")[0].query.has("stockGroupName")).toBe(false);
  });

  it("goes back to the Sales Report", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-back-to-sales-report"));
    expect(page.path()).toBe("/sales-report");
  });
});

describe("Sales Report detail column filters", () => {
  it("narrows the lines before grouping, in both views, with the cards following", async () => {
    const page = open();
    await screen.findByTestId("row-item-101");
    expect(screen.queryByTestId("sales-report-lines-desktop-sales")).toBeNull();

    await page.user.click(screen.getByTestId("sales-report-lines-desktop-location"));
    const filter = await screen.findByRole("dialog", { name: "Location column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "Downtown Store" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

    expect(screen.getByTestId("sales-report-lines-filtered")).toHaveTextContent(/2.*3/);
    expect(kpi("Total Qty")).toHaveTextContent("3");
    expect(kpi("Total Sales")).toHaveTextContent("$ 170");
    expect(screen.getByTestId("row-item-102")).toHaveTextContent("Slim Jeans");

    await page.user.click(screen.getByTestId("button-view-by-sale"));
    expect(screen.getByTestId("row-voucher-41")).toBeInTheDocument();
    expect(screen.queryByTestId("row-voucher-42")).toBeNull();
  });
});
