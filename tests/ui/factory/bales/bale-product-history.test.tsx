/**
 * Bale product history: the yearly month-by-month overview with its totals,
 * the one-month bale list (search, status filter, weight correction) and the
 * all-months list (status filter, hidden costs, read-only users), and the
 * column rules on both bale lists.
 */
import type { JSX } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { vi } from "vitest";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import {
  FactoryBaleProductAllMonths,
  FactoryBaleProductHistory,
  FactoryBaleProductMonthDetail,
} from "@/pages/factory/FactoryBaleProductHistory";
import type { BaleItem, BaleProductHistoryResponse, MonthlyBaleData } from "@/pages/factory/bale-product-history/types";
import { factoryFullAccess } from "../../pageMocks";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE, choose } from "../invoices/factoryTestKit";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);

const BASE = "/factory/bale-product-history/7/9/2026";
const API = "/api/factory/bale-product-history/7/9";

function month(n: number, name: string, balesIn: number, balesOut: number, totalWeight: number): MonthlyBaleData {
  const zero = { balesPending: 0, balesNet: 0, totalWeightOut: 0, totalWeightNet: 0, totalCost: 0 };
  return {
    month: n,
    monthName: name,
    baleCount: balesIn + balesOut,
    balesIn,
    balesOut,
    totalWeight,
    ...zero,
    totalSellingValue: 0,
  };
}

const history: BaleProductHistoryResponse = {
  product: { id: 7, name: "LADY DRESS", articleCode: "HMD-101", weightPerBaleKg: 45, sellingPrice: "90" },
  location: { id: 9, name: "Main" },
  year: 2026,
  monthlyData: [month(1, "January", 3, 1, 180), month(2, "February", 2, 0, 90.125)],
  grandTotal: {
    ...month(0, "", 5, 1, 270.125),
    baleCount: 6,
  },
};

function bale(id: number, status: string, extra: Partial<BaleItem> = {}): BaleItem {
  const base = { weightKg: "45", costPerKg: "1.5", totalCost: "67.5", createdAt: "2026-02-03T08:30:00Z" };
  return { id, baleCode: `B-${id}`, referenceNumber: `REF-${id}`, status, ...base, ...extra };
}
const bales = [
  bale(1, "IN_STOCK"),
  bale(2, "IN_STOCK", { isInLoadingOrder: true }),
  bale(3, "REMOVED", { weightKg: "44.5" }),
];

function open(screenEl: JSX.Element, route: string, path: string, options: RenderPageOptions = {}) {
  return renderPage(screenEl, { appMode: "factory", route, path, axe: FACTORY_AXE, ...options });
}
const openOverview = (options: RenderPageOptions = {}) =>
  open(<FactoryBaleProductHistory />, BASE, "/factory/bale-product-history/:productId/:locationId/:year", options);
const openMonth = (options: RenderPageOptions = {}) =>
  open(
    <FactoryBaleProductMonthDetail />,
    `${BASE}/2`,
    "/factory/bale-product-history/:productId/:locationId/:year/:month",
    options
  );
const openAll = (options: RenderPageOptions = {}) =>
  open(
    <FactoryBaleProductAllMonths />,
    `${BASE}/all`,
    "/factory/bale-product-history/:productId/:locationId/:year/all",
    options
  );

async function applyRule(
  page: { user: { click: (el: Element) => Promise<void> } },
  trigger: string,
  label: string,
  value: string
) {
  await page.user.click(screen.getByTestId(trigger));
  const filter = within(await screen.findByRole("dialog", { name: `${label} column filter` }));
  await page.user.click(filter.getByRole("button", { name: "Deselect all" }));
  await page.user.click(filter.getByRole("checkbox", { name: value }));
  await page.user.click(filter.getByRole("button", { name: "Apply" }));
}

describe("Bale product history — yearly overview", () => {
  it("shows the monthly movement and grand totals and opens a month", async () => {
    const page = openOverview({ api: (api) => api.get(`${API}/2026`, history) });
    expect(await screen.findByTestId("text-total-bales")).toHaveTextContent("6");
    expect(screen.getByText("270.125 kg")).toBeInTheDocument();
    const february = screen.getByTestId("row-month-2");
    expect(
      within(february)
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["February", "2", "0", "90.125"]);
    const total = screen.getByTestId("row-grand-total");
    expect(
      within(total)
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["Grand Total", "5", "1", "270.125"]);
    await page.user.click(february);
    expect(page.path()).toBe(`${BASE}/2`);
  });

  it("opens all months", async () => {
    const page = openOverview({ api: (api) => api.get(`${API}/2026`, history) });
    await page.user.click(await screen.findByTestId("button-show-all-months"));
    expect(page.path()).toBe(`${BASE}/all`);
  });

  it("recovers from a load error, shows an empty year and goes back", async () => {
    const empty = { ...history, monthlyData: [] };
    let fail = true;
    const page = openOverview({ api: (api) => api.get(`${API}/2026`, () => (fail ? respond(500, {}) : empty)) });
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    fail = false;
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No data for 2026")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Back" }));
    expect(page.path()).toBe("/factory/production");
  });
});

describe("Bale product history — one month", () => {
  const withBales = (api: Parameters<NonNullable<RenderPageOptions["api"]>>[0]) =>
    api.get(`${API}/2026/2`, { bales, sellingPrice: "90" });

  it("lists the month's bales with selling price, loading and deleted statuses", async () => {
    openMonth({ api: withBales });
    expect(await screen.findByText("Bales for February 2026")).toBeInTheDocument();
    expect(screen.getByTestId("text-bale-count")).toHaveTextContent("3 bale(s)");
    expect(screen.getByTestId("text-status-2")).toHaveTextContent("Loading");
    expect(screen.getByTestId("text-status-3")).toHaveTextContent("Deleted");
    expect(screen.getByTestId("text-weight-3")).toHaveTextContent("44.5");
    expect(screen.queryByTestId("text-cost-per-kg-1")).toBeNull();
    expect(screen.queryByTestId("text-total-cost-1")).toBeNull();
    expect(screen.getByTestId("text-sell-price-1")).toHaveTextContent("$ 90");
  });

  it("searches and filters by status, then clears", async () => {
    const page = openMonth({ api: withBales });
    await screen.findByTestId("row-bale-1");
    await page.user.type(screen.getByTestId("input-bale-search"), "REF-3");
    expect(screen.queryByTestId("row-bale-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("row-bale-3")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-clear-filters"));
    await choose(page, screen.getByTestId("select-status-filter"), "Loading");
    expect(screen.getAllByTestId(/^row-bale-/).map((r) => r.dataset.testid)).toEqual(["row-bale-2"]);
    await page.user.click(screen.getByTestId("button-ref-lookup-2"));
    expect(page.path()).toBe("/factory/barcode-lookup?ref=REF-2");
  });

  it("corrects a bale's weight", async () => {
    const page = openMonth({ api: (api) => withBales(api).patch("/api/factory/bales/:id/weight", { ok: true }) });
    await page.user.click(await screen.findByTestId("button-edit-weight-1"));
    const weight = await screen.findByLabelText("New weight (kg)");
    await page.user.clear(weight);
    await page.user.type(weight, "46");
    await page.user.click(screen.getByTestId("button-confirm-weight"));
    await waitFor(() => expect(page.sent("PATCH", "/api/factory/bales/1/weight")).toEqual([{ weightKg: "46.000" }]));
  });

  it("hides costs when the user may not see them and shows an empty month", async () => {
    openMonth({
      factoryAccess: { ...factoryFullAccess, hideAllCosts: true },
      api: (api) => api.get(`${API}/2026/2`, { bales: [] }),
    });
    expect(await screen.findByTestId("text-no-data")).toHaveTextContent("No bales found for this month");
    expect(screen.queryByRole("columnheader", { name: "Cost/KG" })).not.toBeInTheDocument();
  });

  it("exports only the filtered bales, without cost columns", async () => {
    const appearance = { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Test Co" };
    const page = openMonth({
      factoryAccess: { ...factoryFullAccess, hiddenCostFields: ["bale_history_cost_per_kg"] },
      api: (api) => withBales(api).get("/api/excel-export/appearance", appearance),
    });
    await screen.findByTestId("row-bale-1");
    await choose(page, screen.getByTestId("select-status-filter"), "Deleted");
    await page.user.click(screen.getByRole("button", { name: "Export" }));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel" }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1), { timeout: 4000 });
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await (downloads.downloadBlob.mock.calls[0][0] as Blob).arrayBuffer());
    const rowsOut = book.worksheets[0].getSheetValues().slice(5);
    expect(rowsOut).toEqual([
      [undefined, "Bale Code", "Reference", "Weight (KG)", "Status", "Date/Time"],
      [undefined, "B-3", "REF-3", 44.5, "Deleted", "03/02/2026 08:30 AM"],
    ]);
  });

  it("narrows the month's bales by the Status column and keeps the month count", async () => {
    const page = openMonth({ api: withBales });
    await screen.findByTestId("row-bale-1");
    await applyRule(page, "factory-bale-month-desktop-status", "Status", "Deleted");
    await waitFor(() => expect(screen.queryByTestId("row-bale-1")).not.toBeInTheDocument());
    expect(screen.getAllByTestId(/^row-bale-/).map((r) => r.dataset.testid)).toEqual(["row-bale-3"]);
    expect(screen.getByTestId("text-bale-count")).toHaveTextContent("3 bale(s)");
  });

  it("offers a retry when the month fails to load", async () => {
    openMonth({ api: (api) => api.get(`${API}/2026/2`, respond(500, {})) });
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("Bale product history — all months", () => {
  it("lists every bale of the year and filters by status", async () => {
    const page = openAll({ api: (api) => api.get(`${API}/all-bales`, { bales, sellingPrice: "0" }) });
    expect(await screen.findByText("All Bales — 2026")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${API}/all-bales`)[0].query.get("year")).toBe("2026");
    expect(screen.getByTestId("text-sell-price-1")).toHaveTextContent("—");
    await choose(page, screen.getByTestId("select-status-filter-all"), "Deleted");
    expect(screen.getByTestId("text-bale-count")).toHaveTextContent("1 of 3 bale(s)");
    await choose(page, screen.getByTestId("select-status-filter-all"), "Sold");
    expect(screen.getByTestId("text-no-data")).toHaveTextContent("No bales match the selected status");
  });

  it("lets editors correct a weight and keeps read-only users out", async () => {
    const page = openAll({
      api: (api) => api.get(`${API}/all-bales`, { bales }).patch("/api/factory/bales/:id/weight", { ok: true }),
    });
    await page.user.click(await screen.findByTestId("button-edit-weight-3"));
    const weight = await screen.findByLabelText("New weight (kg)");
    await page.user.clear(weight);
    await page.user.type(weight, "44.75");
    await page.user.click(screen.getByTestId("button-confirm-weight"));
    await waitFor(() => expect(page.sent("PATCH", "/api/factory/bales/3/weight")).toEqual([{ weightKg: "44.750" }]));
  });

  it("hides weight correction from View Only users and shows an empty year", async () => {
    const page = openAll({ role: "View Only", api: (api) => api.get(`${API}/all-bales`, { bales: [] }) });
    expect(await screen.findByTestId("text-no-data")).toHaveTextContent("No bales found for 2026");
    expect(screen.queryByTitle("Correct weight")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("narrows the year's bales by the Reference column", async () => {
    const page = openAll({ api: (api) => api.get(`${API}/all-bales`, { bales }) });
    await screen.findByTestId("row-bale-1");
    await applyRule(page, "factory-bale-all-months-desktop-reference", "Reference", "REF-2");
    await waitFor(() => expect(screen.queryByTestId("row-bale-1")).not.toBeInTheDocument());
    expect(screen.getByTestId("row-bale-2")).toBeInTheDocument();
    expect(screen.getByTestId("text-bale-count")).toHaveTextContent("1 of 3 bale(s)");
  });

  it("offers a retry when the year fails to load", async () => {
    openAll({ api: (api) => api.get(`${API}/all-bales`, respond(500, {})) });
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
