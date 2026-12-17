/**
 * POS Daybook list (client/src/pages/pos/POSDaybook.tsx): sales KPIs, filters,
 * and the loading / empty / error states of the transaction table.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { openDaybook } from "./posDaybookFixtures";

function kpi(label: string) {
  return defined(
    within(screen.getByRole("region", { name: "Sales summary" })).getByText(label).parentElement,
    "...y' })).getByText(label).parentElement"
  );
}

describe("POS daybook list", () => {
  it("totals posted sales only, excluding optional sales, transfers and other vouchers", async () => {
    const page = openDaybook();
    expect(await screen.findByText("SV-101")).toBeInTheDocument();
    // Sales SV-101 100 + SV-102 50.50 + SV-106 70 = 220.50 over 3 sales.
    expect(kpi("Sales")).toHaveTextContent("3");
    expect(kpi("Total Revenue")).toHaveTextContent("220.50");
    expect(kpi("Avg per Sale")).toHaveTextContent("73.50");
    expect(kpi("Transfers")).toHaveTextContent("1");
    expect(screen.queryByText("SV-104")).toBeNull();
    expect(screen.queryByText("JV-105")).toBeNull();
    const [call] = page.api.callsTo("GET", "/api/vouchers");
    expect(call.query.get("startDate")).toBe(call.query.get("endDate"));
  });

  it("shows only assigned-shop sales to a POS cashier", async () => {
    openDaybook({ role: "POS" });
    expect(await screen.findByText("SV-101")).toBeInTheDocument();
    expect(screen.queryByText("SV-106")).toBeNull();
    expect(screen.getByText("ST-103")).toBeInTheDocument();
    expect(kpi("Total Revenue")).toHaveTextContent("150.50");
  });

  it("filters by type and by search text", async () => {
    const page = openDaybook();
    await screen.findByText("SV-101");
    await page.user.click(screen.getByRole("combobox", { name: "Transaction type" }));
    await page.user.click(await screen.findByRole("option", { name: "Transfers" }));
    expect(screen.queryByText("SV-101")).toBeNull();
    expect(screen.getByText("ST-103")).toBeInTheDocument();
    await page.user.click(screen.getByRole("combobox", { name: "Transaction type" }));
    await page.user.click(await screen.findByRole("option", { name: "All Types" }));
    await page.user.type(screen.getByLabelText("Search POS transactions"), "walk-in");
    expect(screen.getByText("SV-102")).toBeInTheDocument();
    expect(screen.queryByText("SV-101")).toBeNull();
    await page.user.type(screen.getByLabelText("Search POS transactions"), "zzz");
    expect(screen.getByText("No matching transactions")).toBeInTheDocument();
  });

  it("hides a row until hidden rows are shown again", async () => {
    const page = openDaybook();
    await page.user.click(await screen.findByRole("button", { name: "Hide SV-102" }));
    expect(screen.queryByText("SV-102")).toBeNull();
    expect(kpi("Sales")).toHaveTextContent("3");
    await page.user.click(screen.getByRole("button", { name: /Show hidden/i }));
    expect(screen.getByText("SV-102")).toBeInTheDocument();
  });

  it("shows nothing but placeholders while loading", () => {
    openDaybook({ api: (api) => api.get("/api/vouchers", () => new Promise(() => undefined)) });
    expect(screen.queryByText("SV-101")).toBeNull();
    expect(screen.queryByText("No transactions found")).toBeNull();
  });

  it("explains an empty day and offers a new sale to cashiers", async () => {
    const page = openDaybook({ role: "POS", api: (api) => api.get("/api/vouchers", []) });
    expect(await screen.findByText("No transactions found")).toBeInTheDocument();
    expect(kpi("Total Revenue")).toHaveTextContent("0");
    await page.user.click(screen.getByRole("button", { name: "New Sale" }));
    expect(page.path()).toBe("/pos");
  });

  it("reports a failed load and retries", async () => {
    const page = openDaybook({ api: (api) => api.get("/api/vouchers", respond(500, { message: "down" })) });
    expect(await screen.findByText("Failed to load POS transactions")).toBeInTheDocument();
    page.api.get("/api/vouchers", []);
    await page.user.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByText("No transactions found")).toBeInTheDocument();
  });

  it("moves the period a day at a time", async () => {
    const page = openDaybook();
    await screen.findByText("SV-101");
    const before = defined(
      page.api.callsTo("GET", "/api/vouchers")[0].query.get("startDate"),
      ".../vouchers')[0].query.get('startDate')"
    );
    await page.user.click(screen.getByRole("button", { name: /previous day/i }));
    await waitFor(() => expect(page.api.callsTo("GET", "/api/vouchers")).toHaveLength(2));
    const after = defined(
      page.api.callsTo("GET", "/api/vouchers")[1].query.get("startDate"),
      ".../vouchers')[1].query.get('startDate')"
    );
    expect(new Date(before).getTime() - new Date(after).getTime()).toBe(86_400_000);
  });
});
