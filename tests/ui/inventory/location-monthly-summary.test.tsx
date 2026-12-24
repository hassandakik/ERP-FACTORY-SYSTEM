/** Stock Movement by month for one item: totals, drill-down, period, keyboard and the restricted views. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthMe } from "@shared/apiTypes";
import LocationMonthlySummary from "@/pages/location-monthly-summary/LocationMonthlySummary";
import type { MonthlyData } from "@/pages/location-monthly-summary/LocationMonthlySummaryData";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const SUMMARY = "/api/locations/:locationId/stock-items/:stockItemId/monthly-summary";
const DETAIL = "/api/locations/:locationId/stock-items/:stockItemId/monthly-detail";

function monthRow(fields: Partial<MonthlyData> & { month: number; monthName: string }): MonthlyData {
  return {
    openingQty: 0,
    openingValue: 0,
    openingRate: 0,
    inwardQty: 0,
    inwardValue: 0,
    inwardRate: 0,
    outwardQty: 0,
    outwardValue: 0,
    outwardRate: 0,
    closingQty: 0,
    closingValue: 0,
    closingRate: 0,
    ...fields,
  };
}

const march = monthRow({
  month: 3,
  monthName: "March",
  inwardQty: 12.5,
  inwardValue: 250,
  inwardRate: 20,
  outwardQty: 4,
  outwardValue: 120,
  outwardRate: 30,
  closingQty: 8.5,
  closingValue: 170,
  closingRate: 20,
});
const april = monthRow({
  month: 4,
  monthName: "April",
  openingQty: 8.5,
  openingValue: 170,
  openingRate: 20,
  closingQty: 8.5,
  closingValue: 170,
  closingRate: 20,
});
const may = monthRow({ month: 5, monthName: "May" });

const summary = (monthlyData: MonthlyData[] = [march, april, may]) => ({
  stockItem: { id: 9, code: "SH-1", name: "Shirts", uom: "Bales" },
  location: { id: 7, code: "WH", name: "Warehouse" },
  year: 2026,
  monthlyData,
  grandTotal: { ...march, month: undefined, monthName: undefined },
});

function openPage(options: RenderPageOptions & { posUser?: AuthMe; locationId?: number } = {}) {
  const locationId = options.locationId ?? 7;
  return renderPage(<LocationMonthlySummary posUser={options.posUser} />, {
    route: `/locations/${locationId}/stock-items/9/monthly-summary`,
    path: "/locations/:locationId/stock-items/:stockItemId/monthly-summary",
    ...options,
    api: (api) => {
      api.get(SUMMARY, summary());
      options.api?.(api);
    },
  });
}

const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);

describe("Stock movement by month", () => {
  it("shows quantities, rates and values per month and in total", async () => {
    const page = openPage();
    const row = await screen.findByTestId("row-month-3");
    expect(cells(row)).toEqual([
      "March",
      "—",
      "—",
      "—",
      "12.5",
      "20.00",
      "$ 250",
      "4",
      "30.00",
      "$ 120",
      "8.5",
      "20.00",
      "$ 170",
    ]);
    expect(cells(screen.getByRole("row", { name: /^Total/ }))).toEqual([
      "Total",
      "—",
      "—",
      "—",
      "12.5",
      "20.00",
      "$ 250",
      "4",
      "30.00",
      "$ 120",
      "8.5",
      "20.00",
      "$ 170",
    ]);
    expect(screen.getByTestId("text-item-location")).toHaveTextContent("Shirts(SH-1)•Warehouse");
    expect(screen.getByText("avg 20.00 / Bales")).toBeInTheDocument();
    const [call] = page.api.callsTo("GET", SUMMARY);
    expect(Object.fromEntries(call.query)).toEqual({ startDate: "2026-01-01", endDate: "2026-06-15" });
  });

  it("offers a retry when the summary cannot be read", async () => {
    let broken = true;
    const page = openPage({
      api: (api) => {
        api.get(SUMMARY, () => (broken ? respond(500, { message: "boom" }) : summary()));
      },
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    broken = false;
    await page.user.click(retry);
    expect(await screen.findByTestId("row-month-3")).toBeInTheDocument();
  });

  it("opens a month's vouchers by click, and ignores a month where nothing happened", async () => {
    const page = openPage();
    await page.user.click(await screen.findByTestId("row-month-5"));
    expect(page.path()).toBe("/locations/7/stock-items/9/monthly-summary");
    await page.user.click(screen.getByTestId("row-month-4"));
    expect(page.path()).toBe("/locations/7/stock-items/9/vouchers/2026/4");
  });

  it("moves through the months with the arrow keys and opens one with Enter", async () => {
    const page = openPage();
    await screen.findByTestId("row-month-3");
    const selected = () =>
      screen.getAllByTestId(/^row-month-/).findIndex((row) => row.className.includes("bg-primary/10"));
    const press = (...keys: string[]) => keys.forEach((key) => fireEvent.keyDown(window, { key }));
    press("Enter", "x");
    expect(page.path()).toBe("/locations/7/stock-items/9/monthly-summary");
    press("ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown");
    expect(selected()).toBe(2);
    press("ArrowUp");
    expect(selected()).toBe(1);
    press("Enter");
    expect(page.path()).toBe("/locations/7/stock-items/9/vouchers/2026/4");
  });

  it("hides months without movement, and goes back to the full year when they are shown again", async () => {
    const page = openPage();
    await page.user.click(await screen.findByRole("button", { name: "Hide empty months" }));
    expect(screen.queryByTestId("row-month-5")).toBeNull();
    expect(screen.getByTestId("row-month-4")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Show all months" }));
    expect(screen.getByTestId("row-month-5")).toBeInTheDocument();
    expect(page.api.callsTo("GET", SUMMARY).map((call) => call.query.get("endDate"))).toEqual([
      "2026-06-15",
      "2026-12-31",
    ]);
  });

  it("says when the period had no movement at all", async () => {
    openPage({
      api: (api) => {
        api.get(SUMMARY, summary([]));
      },
    });
    expect(await screen.findByText("No stock movement for this period")).toBeInTheDocument();
  });

  it("filters and sorts the months by a column", async () => {
    const page = openPage();
    await screen.findByTestId("row-month-3");
    await page.user.click(screen.getByTestId("location-monthly-closingQty"));
    const menu = await screen.findByRole("dialog", { name: "Closing Qty column filter" });
    await page.user.click(await within(menu).findByRole("checkbox", { name: "0" }));
    await page.user.click(within(menu).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByTestId("row-month-5")).toBeNull());
    expect(screen.getAllByTestId(/^row-month-/)).toHaveLength(2);
  });
});

describe("Transactions behind a quantity", () => {
  const tx = (type: string, qty: number, value: number) => ({
    type,
    date: "2026-03-04",
    reference: `REF-${type}`,
    qty,
    rate: qty === 0 ? 0 : value / qty,
    value,
  });
  const detail = {
    inTransactions: [tx("Transfer In", 10, 200), tx("Credit Note", 2.5, 50)],
    outTransactions: [tx("Sale", 3, 90), tx("Transfer Out", 1, 30), tx("Adjustment -", 0, 0), tx("Other", 0, 0)],
  };
  const detailButton = async (qty: string) =>
    within(await screen.findByTestId("row-month-3")).getByRole("button", { name: qty });

  it("lists what came in or went out that month with its totals", async () => {
    const page = openPage({
      api: (api) => {
        api.get(DETAIL, detail);
      },
    });
    await page.user.click(await detailButton("12.5"));
    const dialog = await screen.findByRole("dialog", { name: /Stock In.*March 2026/ });
    expect(await within(dialog).findByText("REF-Credit Note")).toBeInTheDocument();
    expect(cells(within(dialog).getAllByRole("row")[3])).toEqual([
      "2 transactions · Avg rate: 20.00",
      "12.5",
      "",
      "$ 250",
    ]);
    // The row underneath must not have opened the vouchers as well.
    expect(page.path()).toBe("/locations/7/stock-items/9/monthly-summary");
    await page.user.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await page.user.click(await detailButton("4"));
    const out = await screen.findByRole("dialog", { name: /Stock Out.*March 2026/ });
    expect(within(out).getAllByRole("row")).toHaveLength(6);
    expect(Object.fromEntries(page.api.callsTo("GET", DETAIL)[0].query)).toEqual({ year: "2026", month: "3" });
  });

  it("does not claim there were no transactions when they could not be loaded", async () => {
    let broken = true;
    const page = openPage({
      api: (api) => {
        api.get(DETAIL, () =>
          broken ? respond(500, { message: "boom" }) : { inTransactions: [], outTransactions: [] }
        );
      },
    });
    await page.user.click(await detailButton("4"));
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No transactions found for this period.")).toBeNull();
    broken = false;
    await page.user.click(retry);
    expect(await screen.findByText("No transactions found for this period.")).toBeInTheDocument();
  });
});

describe("Restricted and all-locations views", () => {
  it("shows a POS user quantities without rates or values", async () => {
    const posUser: AuthMe = { id: "p", username: "till", role: "POS" };
    openPage({ posUser });
    expect(cells(await screen.findByTestId("row-month-3"))).toEqual(["March", "—", "12.5", "4", "8.5"]);
    expect(screen.queryByText("Closing Value")).toBeNull();
    expect(screen.queryByTestId("location-monthly-closingValue")).toBeNull();
    expect(screen.getByTestId("location-monthly-closingQty")).toBeInTheDocument();
  });

  it("adds up every location without links to one location's vouchers", async () => {
    const page = openPage({
      locationId: 0,
      api: (api) => {
        api.get("/api/stock-items/:id/monthly-summary", { ...summary(), location: undefined });
      },
    });
    const row = await screen.findByTestId("row-month-3");
    expect(screen.getByRole("heading", { name: "Item Monthly Summary" })).toBeInTheDocument();
    expect(screen.getByTestId("text-item-location")).toHaveTextContent("All Locations");
    expect(within(row).queryByRole("button")).toBeNull();
    await page.user.click(row);
    fireEvent.keyDown(window, { key: "ArrowDown" });
    fireEvent.keyDown(window, { key: "Enter" });
    expect(page.path()).toBe("/locations/0/stock-items/9/monthly-summary");
  });
});

describe("West of Greenwich", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    vi.unstubAllEnvs();
    if (zone === undefined) delete process.env.TZ;
  });

  it("opens vouchers of the year on screen, not the year before", async () => {
    vi.stubEnv("TZ", "America/New_York");
    const page = openPage();
    await page.user.click(await screen.findByTestId("row-month-4"));
    expect(page.path()).toBe("/locations/7/stock-items/9/vouchers/2026/4");
  });
});
