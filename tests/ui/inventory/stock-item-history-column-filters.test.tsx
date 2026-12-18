/**
 * Stock item monthly summary (/stock-items/:id/history) and month vouchers
 * (/stock-items/:id/history/:year/:month) header filters. Rules only hide
 * loaded rows: server running balances, the Grand Total/Totals rows and the
 * Excel export keep the complete authorized year or month, and the Opening
 * Balance row stays pinned above the rules.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import StockItemHistory from "@/pages/stock-item-history/StockItemHistory";
import StockItemVouchers from "@/pages/stock-item-vouchers/StockItemVouchers";
import * as operationalExcelExport from "@/lib/operationalExcelExport";
import { renderPage } from "../pageHarness";

// Spy on the workbook writer (no module mock): the export still builds its sheets.
const excel = { exportOperationalWorkbook: vi.spyOn(operationalExcelExport, "exportOperationalWorkbook") };
beforeEach(() => excel.exportOperationalWorkbook.mockImplementation(async () => []));

const YEAR = new Date().getFullYear();
const ITEM = { id: 11, code: "A1", name: "Apple", uom: "BL" };
const TOTAL = {
  inwardQty: 1200,
  inwardValue: 3000,
  outwardQty: 200,
  outwardValue: 800,
  closingQty: 1000,
  closingValue: 2500,
};
const SUMMARY = {
  stockItem: ITEM,
  year: YEAR,
  monthlyData: [
    {
      month: 1,
      monthName: "January",
      inwardQty: 0,
      inwardValue: 0,
      outwardQty: 0,
      outwardValue: 0,
      closingQty: 0,
      closingValue: 0,
    },
    { month: 2, monthName: "February", ...TOTAL },
  ],
  grandTotal: TOTAL,
};

const txn = (overrides: Record<string, unknown>) => ({
  date: `${YEAR}-02-03`,
  particulars: "",
  vchType: "",
  voucherId: 0,
  inwardQty: 0,
  inwardRate: 0,
  inwardValue: 0,
  outwardQty: 0,
  outwardRate: 0,
  outwardValue: 0,
  closingQty: 0,
  closingRate: 0,
  closingValue: 0,
  ...overrides,
});
const VOUCHERS = {
  stockItem: ITEM,
  year: YEAR,
  month: 2,
  monthName: "February",
  transactions: [
    txn({
      date: "",
      particulars: "Opening Balance",
      closingQty: 50,
      closingRate: 2,
      closingValue: 100,
      isOpeningBalance: true,
    }),
    txn({
      particulars: "Atlas Imports",
      vchType: "Purchase Import",
      voucherId: 5,
      poId: 31,
      inwardQty: 1150,
      inwardRate: 2.5,
      inwardValue: 2875,
      closingQty: 1200,
      closingRate: 2.5,
      closingValue: 2975,
    }),
    txn({
      date: `${YEAR}-02-10`,
      particulars: "Walk-in",
      vchType: "POS Sale",
      voucherId: 77,
      isPOS: true,
      posSellingRate: 4,
      posSellingValue: 800,
      outwardQty: 200,
      outwardRate: 2.5,
      outwardValue: 500,
      closingQty: 1000,
      closingRate: 2.5,
      closingValue: 2500,
    }),
  ],
  totals: {
    inwardQty: 1150,
    inwardRate: 2.5,
    inwardValue: 2875,
    outwardQty: 200,
    outwardRate: 4,
    outwardValue: 800,
    closingQty: 1000,
    closingRate: 2.5,
    closingValue: 2500,
  },
};

const openHistory = () =>
  renderPage(<StockItemHistory />, {
    route: "/stock-items/11/history",
    path: "/stock-items/:id/history",
    api: (api) => api.get("/api/stock-items/:id/monthly-summary", SUMMARY),
  });
const openVouchers = () =>
  renderPage(<StockItemVouchers />, {
    route: `/stock-items/11/history/${YEAR}/2`,
    path: "/stock-items/:id/history/:year/:month",
    api: (api) => api.get("/api/stock-items/:id/vouchers/:year/:month", VOUCHERS),
  });
type Page = ReturnType<typeof openHistory>;

async function openPicker(page: Page, testId: string, label: string) {
  await page.user.click(screen.getByTestId(testId));
  return screen.findByRole("dialog", { name: `${label} column filter` });
}
async function condition(page: Page, testId: string, label: string, operator: string, value: string) {
  const picker = await openPicker(page, testId, label);
  await page.user.click(within(picker).getByText("Filter by condition"));
  await page.user.selectOptions(within(picker).getByLabelText("Condition operator"), operator);
  await page.user.type(within(picker).getByLabelText("Condition value"), value);
  await page.user.click(within(picker).getByRole("button", { name: "Apply condition" }));
}
const desktopRows = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .map((row) => row.getAttribute("data-testid") ?? row.textContent);
const lastWorkbookRows = () => {
  const [workbook] = defined(excel.exportOperationalWorkbook.mock.lastCall, "...portOperationalWorkbook.mock.lastCall");
  return workbook.sheets[0].rows;
};
async function exportExcel(page: Page) {
  excel.exportOperationalWorkbook.mockClear();
  await page.user.click(screen.getByTestId("button-export-menu"));
  await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
  await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalled());
}

describe("Stock item monthly summary column filters", () => {
  it("hides months without outward movement while the Grand Total and export keep the year", async () => {
    const page = openHistory();
    await screen.findByTestId("text-item-name");
    expect(screen.getByTestId("stock-history-months-mobile-filters")).toBeInTheDocument();

    await condition(page, "stock-history-months-desktop-outwardQty", "Outwards Qty", "gte", "1");
    await waitFor(() => expect(desktopRows()).not.toContain("row-month-1"));
    expect(desktopRows()).toContain("row-month-2");
    expect(screen.getByTestId("stock-history-months-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(screen.getByText("Grand Total").closest("tr")?.textContent).toBe(
      "Grand Total1,200$ 3,000200$ 8001,000$ 2,500"
    );

    await exportExcel(page);
    expect(lastWorkbookRows()).toHaveLength(2);

    await page.user.click(within(screen.getByTestId("stock-history-months-filtered")).getByRole("button"));
    await waitFor(() => expect(desktopRows()).toContain("row-month-1"));
  });

  it("starts with no rules after the year changes", async () => {
    const page = openHistory();
    await screen.findByTestId("text-item-name");
    await condition(page, "stock-history-months-desktop-month", "Month", "contains", "Feb");
    await waitFor(() => expect(desktopRows()).not.toContain("row-month-1"));

    await page.user.click(screen.getByTestId("select-year"));
    await page.user.click(await screen.findByRole("option", { name: String(YEAR - 1) }));
    await waitFor(() => expect(desktopRows()).toContain("row-month-1"));
    expect(screen.queryByTestId("stock-history-months-filtered")).toBeNull();
  });
});

describe("Stock item month voucher column filters", () => {
  it("keeps the Opening Balance and each row's server balance when a voucher type is filtered", async () => {
    const page = openVouchers();
    await screen.findByTestId("text-item-name");
    expect(screen.getByTestId("stock-history-vouchers-mobile-filters")).toBeInTheDocument();

    const picker = await openPicker(page, "stock-history-vouchers-desktop-vchType", "Vch Type");
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "POS Sale" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(desktopRows()).not.toContain("row-txn-1"));
    expect(desktopRows()).toEqual(expect.arrayContaining(["row-txn-0", "row-txn-2"]));
    expect(screen.getByTestId("stock-history-vouchers-filtered")).toHaveTextContent("Showing 1 of 2");
    const pos = screen.getAllByTestId("row-txn-2")[0];
    expect(pos.textContent).toContain("1,000$ 2.50$ 2,500");
    expect(screen.getAllByText("Totals")[0].closest("tr")?.textContent).toBe(
      "Totals1,150$ 2.50$ 2,875200$ 4$ 8001,000$ 2.50$ 2,500"
    );
    await page.user.click(screen.getAllByTestId("link-particulars-2")[0]);
    expect(page.path()).toBe("/pos/edit/77");
  });

  it("filters the displayed POS selling rate and exports every transaction", async () => {
    const page = openVouchers();
    await screen.findByTestId("text-item-name");
    await condition(page, "stock-history-vouchers-desktop-outwardRate", "Outwards Rate", "equals", "4");
    await waitFor(() => expect(desktopRows()).not.toContain("row-txn-1"));
    expect(desktopRows()).toContain("row-txn-2");

    await exportExcel(page);
    expect(lastWorkbookRows()).toHaveLength(3);
  });
});

it.each(["months", "vouchers"])("shows one label per %s heading and keeps full mobile names", async (section) => {
  const monthly = section === "months";
  if (monthly) openHistory();
  else openVouchers();
  await screen.findByTestId("text-item-name");
  const check = (field: string, label: string, fullName = label) => {
    const prefix = `stock-history-${section}`;
    const button = screen.getByTestId(`${prefix}-desktop-${field}`);
    expect(button.closest("th")?.textContent?.trim()).toBe(label);
    expect(button).toHaveAccessibleName(`Filter ${fullName}`);
    expect(screen.getByTestId(`${prefix}-mobile-${field}`)).toHaveTextContent(fullName);
  };
  if (monthly) check("month", "Month");
  else {
    check("date", "Date");
    check("particulars", "Particulars");
    check("vchType", "Vch Type");
  }
  for (const [field, group] of Object.entries({ inward: "Inwards", outward: "Outwards", closing: "Closing" })) {
    for (const metric of monthly ? ["Qty", "Value"] : ["Qty", "Rate", "Value"]) {
      check(field + metric, metric, `${group} ${metric}`);
    }
  }
});
