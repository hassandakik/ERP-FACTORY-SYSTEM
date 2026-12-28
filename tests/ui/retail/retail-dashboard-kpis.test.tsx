/**
 * Retail dashboard: KPI tiles, the ranking and stock tables, the reconciliation
 * banner and the report request built from the period and location filters.
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { CLEAN_AUDIT, DASHBOARD, DASHBOARD_URL, openDashboard } from "./retail-dashboard-page";

function tile(title: string) {
  return defined(
    screen
      .getByText(title, { selector: "[data-responsive-stat-card] span" })
      .closest<HTMLElement>("[data-responsive-stat-card]"),
    "...ement>('[data-responsive-stat-card]')"
  );
}

/** Body rows of the card titled `title`. */
function tableRows(title: string) {
  let card = screen.getByText(title);
  while (!card.querySelector("table")) card = defined(card.parentElement, "card.parentElement");
  return within(card)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);
}

describe("Retail dashboard — figures", () => {
  it("shows the period's money and stock KPIs", async () => {
    openDashboard();
    await screen.findByText("12,345.60");
    expect(tile("Revenue")).toHaveTextContent("Revenue12,345.60Net of returns and cancellations");
    expect(tile("COGS")).toHaveTextContent("COGS7,000.10Sale-time cost snapshots");
    expect(tile("Gross profit")).toHaveTextContent("Gross profit5,345.50Revenue minus COGS");
    expect(tile("Inventory value")).toHaveTextContent("Inventory value25,810.401,234 units on hand");
    expect(tile("Products")).toHaveTextContent("Products48310 variants");
    expect(tile("Units sold")).toHaveTextContent("Units sold512Net units in selected period");
    expect(tile("Low stock")).toHaveTextContent("Low stock3Variant/location rows at threshold");
    expect(tile("Out of stock")).toHaveTextContent("Out of stock2Active variants with no stock");
  });

  it("ranks products, brands, sizes and locations with quantity, revenue and profit", async () => {
    openDashboard();
    await screen.findByText("Linen Shirt", { selector: "td" });
    expect(tableRows("Best-selling products")).toEqual(["Linen Shirt12420.00180.50", "Denim Skirt4.599.99-3.20"]);
    expect(tableRows("Best-selling brands")).toEqual(["Zara16519.99177.30"]);
    expect(tableRows("Best-selling sizes")).toEqual(["M10300.00"]);
    expect(tableRows("Sales by location")).toEqual(["No activity in this period."]);
  });

  it("lists low, out-of-stock and slow-moving variants", async () => {
    openDashboard();
    await screen.findByText("Linen Shirt", { selector: "td" });
    expect(tableRows("Low-stock items")).toEqual(["Linen ShirtLS-1BlueMDowntown Store13"]);
    expect(tableRows("Out-of-stock products")).toEqual(["Denim SkirtZR-0002——0"]);
    expect(tableRows("Slow-moving inventory")).toEqual([
      "Silk ScarfSS-1RedOne Size7Never",
      "Wool CoatWC-1GreyL215/08/2026",
    ]);
  });

  it("says when there is nothing to review", async () => {
    openDashboard({
      api: (api) =>
        api.get(DASHBOARD_URL, { ...DASHBOARD, lowStock: [], outOfStock: [], slowMoving: [], bestSellingProducts: [] }),
    });
    expect(await screen.findAllByText("Nothing to review.")).toHaveLength(3);
    expect(tableRows("Best-selling products")).toEqual(["No activity in this period."]);
  });

  it("asks for the last 30 days, then for the chosen location and dates", async () => {
    const page = openDashboard();
    await screen.findByText("12,345.60");
    const first = Object.fromEntries(page.api.callsTo("GET", DASHBOARD_URL)[0].query);
    expect(first).toEqual({ from: expect.any(String), to: expect.any(String), slowMovingDays: "60", limit: "10" });
    const days = (Date.parse(first.to) - Date.parse(first.from)) / 86_400_000;
    expect(Math.round(days)).toBe(31);

    // The first Location filter is the dashboard's; the variant report below has its own.
    await page.user.click(screen.getAllByRole("combobox", { name: "Location" })[0]);
    await page.user.click(await screen.findByRole("option", { name: "Downtown Store" }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
    await waitFor(() =>
      expect(
        Object.fromEntries(
          defined(page.api.callsTo("GET", DASHBOARD_URL).at(-1), "....callsTo('GET', DASHBOARD_URL).at(-1)").query
        )
      ).toEqual({
        from: new Date("2026-11-01T00:00:00").toISOString(),
        to: new Date("2026-11-30T23:59:59.999").toISOString(),
        slowMovingDays: "60",
        limit: "10",
        locationId: "4",
      })
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh" })).toBeEnabled());
    const before = page.api.callsTo("GET", DASHBOARD_URL).length;
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(page.api.callsTo("GET", DASHBOARD_URL)).toHaveLength(before + 1));
    fireEvent.click(screen.getByTestId("button-prev-day"));
    expect(screen.getByLabelText("From")).not.toHaveValue("2026-11-01");
    fireEvent.click(screen.getByTestId("button-next-day"));
    expect(screen.getByLabelText("From")).toHaveValue("2026-11-01");
    expect(screen.getByLabelText("To")).toHaveValue("2026-11-30");
  });

  it("reports a clean reconciliation, or the first blocking issues", async () => {
    openDashboard();
    expect(await screen.findByText("Retail reconciliation is clean")).toBeInTheDocument();
    expect(screen.getByText("0 blocking errors · 1 warning")).toBeInTheDocument();
  });

  it("summarises the reconciliation issues that need attention", async () => {
    openDashboard({
      api: (api) =>
        api.get("/api/retail/reporting/audit", {
          ...CLEAN_AUDIT,
          ready: false,
          errors: 1,
          warnings: 2,
          issues: [
            { code: "a", severity: "error", count: 1, message: "Negative stock at Downtown" },
            { code: "b", severity: "warning", count: 2, message: "Sales without cost" },
            { code: "c", severity: "warning", count: 1, message: "Hidden third issue" },
          ],
        }),
    });
    expect(await screen.findByText("Retail reconciliation needs attention")).toBeInTheDocument();
    expect(screen.getByText("1 blocking error · 2 warnings")).toBeInTheDocument();
    expect(screen.getByText("Negative stock at Downtown · Sales without cost")).toBeInTheDocument();
    expect(screen.queryByText(/Hidden third issue/)).toBeNull();
  });

  it("shows the server's reason when the report cannot load, with zero KPIs", async () => {
    openDashboard({ api: (api) => api.get(DASHBOARD_URL, respond(500, { message: "Reporting database offline" })) });
    expect(await screen.findByText("Reporting database offline")).toBeInTheDocument();
    expect(tile("Revenue")).toHaveTextContent("Revenue0.00");
    expect(screen.queryByText("Best-selling products")).toBeNull();
  });

  it("only offers reporting to retail companies", async () => {
    const page = openDashboard({ company: { companyType: "erp" } });
    expect(
      await screen.findByText("Retail reporting is only available for Retail / Variant Inventory companies.")
    ).toBeInTheDocument();
    expect(page.api.callsTo("GET", DASHBOARD_URL)).toEqual([]);
  });

  it("opens the low or out-of-stock products of the chosen location from their cards", async () => {
    const page = openDashboard();
    await screen.findByText("12,345.60");
    expect(tile("Gross profit")).not.toHaveAttribute("role");
    await page.user.click(tile("Low stock"));
    expect(page.path()).toBe("/retail/inventory?stock=low");
    await page.user.click(screen.getAllByRole("combobox", { name: "Location" })[0]);
    await page.user.click(await screen.findByRole("option", { name: "Downtown Store" }));
    await page.user.click(tile("Out of stock"));
    expect(page.path()).toBe("/retail/inventory?stock=out&location=4");
  });

  it("goes to the inventory workspace from the header and the retail switcher", async () => {
    const page = openDashboard();
    await screen.findByText("12,345.60");
    const nav = screen.getByRole("navigation", { name: "Retail" });
    await page.user.click(within(nav).getByRole("button", { name: "Inventory" }));
    expect(page.path()).toBe("/retail/inventory");
  });
});
