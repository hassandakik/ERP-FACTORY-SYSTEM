/** Supplier profit review: what a supplier's containers cost, sold for and are still owed. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import SupplierProfitReconciliation from "@/pages/supplier-profit-reconciliation/SupplierProfitReconciliation";
import { dollars, firstDay, lastDay } from "@/pages/supplier-profit-reconciliation/SupplierProfitReconciliationParts";
import { fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const ROOT = "/api/supplier-profit-reconciliation";
const totals = {
  salesRevenue: 900,
  storedProfit: 250,
  offloadedBase: 600,
  offloadingCharges: 60.5,
  currentStock: 300,
  otwBase: 100,
  otwContainers: 1,
  offloadedContainers: 3,
  modeledProfit: 260,
  modeledVsRecordedGap: 10,
};

function openPage(api: RenderPageOptions["api"] = () => undefined) {
  return renderPage(<SupplierProfitReconciliation />, {
    route: "/supplier-profit-reconciliation",
    api: (fake) => {
      fake.get(`${ROOT}/options`, {
        suppliers: [
          { id: 7, name: "Acme", stock_group_id: null },
          { id: 8, name: "Harbour", stock_group_id: 2 },
        ],
        groups: [{ id: 2, name: "Shoes" }],
      });
      fake.get(`${ROOT}/report`, ({ query }) => ({
        supplier: { id: 7, name: query.get("supplierId") === "8" ? "Harbour Ltd" : "Acme Ltd" },
        totals,
        warnings: [],
      }));
      fake.get("/api/suppliers/:id/balance", { balance: "-75.25" });
      api(fake);
    },
  });
}
type Page = ReturnType<typeof openPage>;
const figure = (label: string | RegExp) => screen.getByText(label).parentElement;
const lastQuery = (page: Page) => page.api.callsTo("GET", `${ROOT}/report`).at(-1)?.query.toString();
const period = () => screen.getByRole("combobox", { name: "Date selection" });

describe("supplier profit review", () => {
  it("opens on the first supplier and explains the difference for all time", async () => {
    const page = openPage();
    expect(await screen.findByRole("heading", { name: "Acme Ltd" })).toBeInTheDocument();
    expect(figure("Offloading cost (3 offloaded containers)")).toHaveTextContent("$60.50");
    expect(figure("Total cost of all containers")).toHaveTextContent("$760.50");
    expect(figure("Total stock + sales")).toHaveTextContent("$1,200.00");
    expect(figure("Calculated profit from containers")).toHaveTextContent("$260.00");
    expect(figure("Difference")).toHaveTextContent("$10.00");
    await waitFor(() => expect(figure("Amount owed to supplier")).toHaveTextContent("-$75.25"));
    await page.user.selectOptions(screen.getByRole("combobox", { name: "Stock group" }), "Shoes");
    await waitFor(() => expect(lastQuery(page)).toBe("supplierId=7&groupId=2"));
    // Another supplier starts without the group chosen for the first.
    await page.user.selectOptions(screen.getByRole("combobox", { name: "Supplier" }), "Harbour");
    expect(await screen.findByRole("heading", { name: "Harbour Ltd" })).toBeInTheDocument();
    expect(lastQuery(page)).toBe("supplierId=8");
  });

  it("asks for exactly the chosen day, month, year or range", async () => {
    const page = openPage();
    await screen.findByRole("heading", { name: "Acme Ltd" });
    await page.user.selectOptions(period(), "Specific month");
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2028-02" } });
    await waitFor(() => expect(lastQuery(page)).toBe("supplierId=7&startDate=2028-02-01&endDate=2028-02-29"));
    // Profit from containers is only modelled over all time.
    expect(await screen.findByText("2028-02-01 — 2028-02-29")).toBeInTheDocument();
    expect(screen.queryByText("Difference")).toBeNull();
    await page.user.selectOptions(period(), "Specific day");
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2026-03-05" } });
    await waitFor(() => expect(lastQuery(page)).toBe("supplierId=7&startDate=2026-03-05&endDate=2026-03-05"));
    await page.user.selectOptions(period(), "Specific year");
    await fill(screen.getByRole("textbox", { name: "Year" }), "202");
    expect(await screen.findByText("Choose a valid date range.")).toBeInTheDocument();
    await fill(screen.getByRole("textbox", { name: "Year" }), "2025");
    await waitFor(() => expect(lastQuery(page)).toBe("supplierId=7&startDate=2025-01-01&endDate=2025-12-31"));
    await page.user.click(await screen.findByRole("button", { name: "Open Sales Report" }));
    expect(page.path()).toBe("/sales-report?startDate=2025-01-01&endDate=2025-12-31");
    await page.user.selectOptions(period(), "Custom date range");
    expect(await screen.findByText("Beginning — Now")).toBeInTheDocument();
  });

  it("says what could not be loaded, and refreshes all of it", async () => {
    const page = openPage((api) => {
      api.get(`${ROOT}/report`, respond(403, { message: "Report is not available" }));
      api.get("/api/suppliers/:id/balance", respond(403, {}));
    });
    expect(await screen.findByText("Report is not available", undefined, { timeout: 8000 })).toBeInTheDocument();
    page.api.get(`${ROOT}/report`, { supplier: { id: 7, name: "Acme Ltd" }, totals, warnings: [] });
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByRole("heading", { name: "Acme Ltd" });
    await waitFor(() => expect(figure("Amount owed to supplier")).toHaveTextContent("Unavailable"), { timeout: 8000 });
  }, 20000);

  it("says when suppliers cannot be read or there are none", async () => {
    const page = openPage((api) => api.get(`${ROOT}/options`, respond(403, {})));
    expect(await screen.findByText("Could not load suppliers", undefined, { timeout: 8000 })).toBeInTheDocument();
    page.unmount();
    openPage((api) => api.get(`${ROOT}/options`, { suppliers: [], groups: [] }));
    expect(await screen.findByText("No container-linked suppliers in this company.")).toBeInTheDocument();
  }, 12000);

  it("finds the ends of a month", () => {
    expect([firstDay("2026-02"), lastDay("2026-02"), lastDay("2026-12")]).toEqual([
      "2026-02-01",
      "2026-02-28",
      "2026-12-31",
    ]);
    expect([firstDay(""), lastDay("2026")]).toEqual(["", ""]);
    expect([dollars(null), dollars("-3.456")]).toEqual(["$0.00", "-$3.46"]);
  });
});
