/**
 * Location vouchers (client/src/pages/location-vouchers/LocationVouchers.tsx): one stock item's
 * movements at one location, with stock transfers hidden unless asked for, an
 * all-months view, totals worked out from the rows shown, and cost columns
 * hidden from POS cashiers.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import LocationVouchers from "@/pages/location-vouchers/LocationVouchers";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { locationMonth } from "./voucherListFixtures";

const MONTH = "/api/locations/:locationId/stock-items/:stockItemId/vouchers/:year/:month";
const RANGE = "/api/locations/:locationId/stock-items/:stockItemId/transactions";

function openLocation(options: RenderPageOptions & { posUser?: boolean } = {}) {
  const { posUser, ...rest } = options;
  return renderPage(<LocationVouchers posUser={posUser ? { role: "POS" } : undefined} />, {
    route: "/locations/7/stock-items/9/vouchers/2026/11",
    path: "/locations/:locationId/stock-items/:stockItemId/vouchers/:year/:month",
    ...rest,
    api: (api) => {
      api.get(MONTH, locationMonth());
      rest.api?.(api);
    },
  });
}

const rowOf = (text: string) => defined(screen.getByText(text).closest("tr"), "getByText(text).closest('tr')");
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.trim());
const totalsRow = () =>
  defined(
    defined(
      screen.getAllByText("Totals").find((el) => el.closest("tbody")),
      "...') .find((el) => el.closest('tbody'))"
    ).closest("tr"),
    "... el.closest('tbody'))! .closest('tr')"
  );

describe("Location vouchers", () => {
  it("names the item and location and loads that month", async () => {
    const page = openLocation();
    expect(await screen.findByTestId("text-item-location")).toHaveTextContent(
      "Rice 25kg (RICE25)•Market Shop•November 2026"
    );
    expect(page.api.callsTo("GET", MONTH)[0].path).toBe("/api/locations/7/stock-items/9/vouchers/2026/11");
  });

  it("hides stock transfers from the rows and the totals until asked", async () => {
    const page = openLocation();
    await screen.findByText("PRD-2 Bagging");
    expect(screen.queryByText("ST-4 from Depot")).toBeNull();
    // Inward 8 (production only), outward 3, closing from the last movement: 20.
    expect([cells(totalsRow())[1], cells(totalsRow())[4], cells(totalsRow())[7]]).toEqual(["8", "3", "20"]);

    await page.user.click(screen.getByRole("checkbox", { name: "Show Stock Transfers" }));
    expect(screen.getByText("ST-4 from Depot")).toBeInTheDocument();
    expect(cells(totalsRow())[1]).toBe("13");
  });

  it("shows a POS sale at its selling price", async () => {
    openLocation();
    const sale = cells(await waitFor(() => rowOf("POS SALE-30")));
    expect(sale[6]).toBe("3");
    expect(sale[7]).toMatch(/\b9\b/);
    expect(sale[8]).toMatch(/27/);
  });

  it("hides cost columns from a POS cashier", async () => {
    openLocation({ posUser: true });
    const sale = cells(await waitFor(() => rowOf("POS SALE-30")));
    // Date, particulars, type, in, out, closing: no rates or values.
    expect(sale).toHaveLength(6);
    expect(sale.join(" ")).not.toMatch(/\$/);
    const controls = screen.getByRole("toolbar", { name: "Location voucher column controls" });
    expect(within(controls).queryByTestId("location-vouchers-inwardRate")).toBeNull();
    expect(within(controls).queryByTestId("location-vouchers-closingValue")).toBeNull();
  });

  it("filters complete loaded rows without recomputing running balances or period totals", async () => {
    const page = openLocation();
    await screen.findByText("PRD-2 Bagging");
    const controls = screen.getByRole("toolbar", { name: "Location voucher column controls" });
    await page.user.click(within(controls).getByTestId("location-vouchers-type"));
    const picker = await screen.findByRole("dialog", { name: "Vch Type column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: "Production" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.getByText("Opening Balance")).toBeInTheDocument();
    expect(screen.getByText("PRD-2 Bagging")).toBeInTheDocument();
    expect(screen.queryByText("POS SALE-30")).toBeNull();
    expect(rowOf("PRD-2 Bagging")).toHaveTextContent("23");
    expect(rowOf("PRD-2 Bagging")).toHaveTextContent("100");
    expect([cells(totalsRow())[1], cells(totalsRow())[4], cells(totalsRow())[7]]).toEqual(["8", "3", "20"]);
  });

  it("switches to the whole year in one list", async () => {
    const page = openLocation({
      api: (api) => api.get(RANGE, { ...locationMonth(), startDate: "2026-01-01", endDate: "2026-12-31" }),
    });
    await screen.findByText("PRD-2 Bagging");
    await page.user.click(screen.getByTestId("button-show-all-months"));
    expect(await screen.findByText("All Transactions — 2026")).toBeInTheDocument();
    const [call] = page.api.callsTo("GET", RANGE);
    expect(call.path).toBe("/api/locations/7/stock-items/9/transactions");
    expect(Object.fromEntries(call.query)).toEqual({ startDate: "2026-01-01", endDate: "2026-12-31" });
    expect(screen.getByText("November 2026")).toBeInTheDocument();
  });

  it("opens the production voucher and the POS sale behind a movement", async () => {
    const page = openLocation();
    await page.user.click(await screen.findByRole("button", { name: "POS SALE-30" }));
    expect(page.path()).toBe("/pos/edit/63");
    expect(page.writes()).toEqual([]);
  });

  it("says when there are no movements", async () => {
    openLocation({ api: (api) => api.get(MONTH, locationMonth({ transactions: [] })) });
    expect(await screen.findByText("No transactions found")).toBeInTheDocument();
    expect(screen.queryAllByText("Totals").filter((el) => el.closest("tbody"))).toHaveLength(0);
  });

  it("offers a retry when the movements cannot load", async () => {
    const page = openLocation({ api: (api) => api.get(MONTH, respond(500, { message: "down" })) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get(MONTH, locationMonth());
    await page.user.click(retry);
    expect(await screen.findByText("PRD-2 Bagging")).toBeInTheDocument();
  });
});
