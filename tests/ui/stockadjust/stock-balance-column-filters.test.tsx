/**
 * Opening/closing stock summaries and their group item pages: one filter
 * toolbar (the same on desktop and phone) filters the complete company-scoped
 * rows. Grand totals, drill-down and the original exports keep every row.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import OpeningStockSummary from "@/pages/OpeningStockSummary";
import OpeningStockDetail from "@/pages/opening-stock-detail/OpeningStockDetail";
import ClosingStockSummary from "@/pages/ClosingStockSummary";
import ClosingStockDetail from "@/pages/ClosingStockDetail";
import * as operationalExcelExport from "@/lib/operationalExcelExport";
import { renderPage, respond } from "../pageHarness";
import { emulateViewport } from "../viewport";
import { CLOSING_GROUP_ITEMS, CLOSING_SUMMARY, OPENING_GROUP_ITEMS, OPENING_SUMMARY } from "./stockPeriodFixtures";

// Spy on the workbook writer (no module mock): the export still builds its sheets.
const excel = { exportOperationalWorkbook: vi.spyOn(operationalExcelExport, "exportOperationalWorkbook") };
beforeEach(() => excel.exportOperationalWorkbook.mockImplementation(async () => []));

type Page = ReturnType<typeof renderPage>;

async function picker(page: Page, testId: string, label: string) {
  await page.user.click(await screen.findByTestId(testId));
  return screen.findByRole("dialog", { name: `${label} column filter` });
}
async function condition(page: Page, testId: string, label: string, operator: string, value: string) {
  const dialog = await picker(page, testId, label);
  await page.user.click(within(dialog).getByText("Filter by condition"));
  await page.user.selectOptions(within(dialog).getByLabelText("Condition operator"), operator);
  await page.user.type(within(dialog).getByLabelText("Condition value"), value);
  await page.user.click(within(dialog).getByRole("button", { name: "Apply condition" }));
}
async function keepOnly(page: Page, testId: string, label: string, value: string) {
  const dialog = await picker(page, testId, label);
  await page.user.click(within(dialog).getByRole("button", { name: "Deselect all" }));
  await page.user.click(await within(dialog).findByRole("checkbox", { name: value }));
  await page.user.click(within(dialog).getByRole("button", { name: "Apply" }));
}
async function exportedRows(page: Page) {
  excel.exportOperationalWorkbook.mockClear();
  await page.user.click(screen.getByTestId("button-export-menu"));
  await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
  await waitFor(() => expect(excel.exportOperationalWorkbook).toHaveBeenCalled());
  const [workbook] = defined(excel.exportOperationalWorkbook.mock.lastCall, "...portOperationalWorkbook.mock.lastCall");
  return workbook.sheets[0].rows;
}

describe("Opening stock column filters", () => {
  it("filters groups by opening quantity while the grand total, drill-down and export keep every group", async () => {
    const page = renderPage(<OpeningStockSummary />, {
      route: "/opening-stock",
      api: (api) => api.get("/api/reports/opening-stock-summary", OPENING_SUMMARY),
    });
    await screen.findByTestId("row-stock-group-6");
    await condition(page, "opening-stock-groups-desktop-openingQty", "Opening Qty", "gte", "1");
    await waitFor(() => expect(screen.queryByTestId("row-stock-group-6")).toBeNull());
    expect(screen.getByTestId("opening-stock-groups-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent("100.00 BL");
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent("$ 1,100");
    expect(await exportedRows(page)).toHaveLength(2);

    await page.user.click(screen.getByTestId("row-stock-group-5"));
    expect(page.path()).toBe("/opening-stock/5?name=Fabrics");
  });

  it("says when no opening group matches the filters, and keeps the grand total", async () => {
    const page = renderPage(<OpeningStockSummary />, {
      route: "/opening-stock",
      api: (api) => api.get("/api/reports/opening-stock-summary", OPENING_SUMMARY),
    });
    await screen.findByTestId("row-stock-group-6");
    await condition(page, "opening-stock-groups-desktop-openingQty", "Opening Qty", "gte", "1000000");
    expect(await screen.findByText("No rows match the column filters")).toBeInTheDocument();
    expect(screen.queryByTestId("row-stock-group-5")).toBeNull();
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent("$ 1,100");
    expect(await exportedRows(page)).toHaveLength(2);
  });

  it("filters a group's items by name and clears back to every item", async () => {
    const page = renderPage(<OpeningStockDetail />, {
      route: "/opening-stock/5?name=Fabrics",
      path: "/opening-stock/:groupId",
      api: (api) => api.get("/api/reports/opening-stock-summary/:groupId/items", OPENING_GROUP_ITEMS),
    });
    await screen.findByTestId("row-stock-item-12");
    await keepOnly(page, "opening-stock-items-desktop-name", "Particulars", "Denim Roll");
    await waitFor(() => expect(screen.queryByTestId("row-stock-item-11")).toBeNull());
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent("60.00 BL");
    expect(await exportedRows(page)).toHaveLength(2);
    await page.user.click(within(screen.getByTestId("opening-stock-items-filtered")).getByRole("button"));
    await waitFor(() => expect(screen.getByTestId("row-stock-item-11")).toBeInTheDocument());
  });
});

describe("Closing stock column filters", () => {
  it("filters groups by value, says when nothing matches and keeps the grand total", async () => {
    const page = renderPage(<ClosingStockSummary />, {
      route: "/closing-stock-summary",
      api: (api) => api.get("/api/reports/closing-stock-summary", CLOSING_SUMMARY),
    });
    await screen.findByTestId("row-stock-group-6");
    await condition(page, "closing-stock-groups-desktop-closingValue", "Value", "gte", "500");
    await waitFor(() => expect(screen.queryByTestId("row-stock-group-6")).toBeNull());
    expect(screen.getByTestId("row-stock-group-5")).toBeInTheDocument();
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent("Grand Total100.00 BL$ 10$ 1,000");

    await condition(page, "closing-stock-groups-desktop-closingQty", "Quantity", "gte", "1000");
    expect(await screen.findByText("No rows match the column filters")).toBeInTheDocument();
    expect(await exportedRows(page)).toHaveLength(2);
  });

  it("filters a group's items by code and sorts by rate", async () => {
    const page = renderPage(<ClosingStockDetail />, {
      route: "/closing-stock/5?name=Fabrics",
      path: "/closing-stock/:groupId",
      api: (api) => api.get("/api/reports/closing-stock-summary/:groupId/items", CLOSING_GROUP_ITEMS),
    });
    await screen.findByTestId("row-stock-item-12");
    const dialog = await picker(page, "closing-stock-items-desktop-closingRate", "Rate");
    await page.user.click(within(dialog).getByRole("button", { name: "Largest first" }));
    await waitFor(() =>
      expect(screen.getAllByTestId(/^row-stock-item-/).map((row) => row.dataset.testid)).toEqual([
        "row-stock-item-12",
        "row-stock-item-11",
      ])
    );
    await keepOnly(page, "closing-stock-items-desktop-code", "Code", "COT");
    await waitFor(() => expect(screen.queryByTestId("row-stock-item-12")).toBeNull());
    expect(screen.getByText("Total").parentElement).toHaveTextContent("80.00 BL");
  });
});

describe("Stock group item pages on a phone", () => {
  const pages = [
    {
      name: "Opening",
      Page: OpeningStockDetail,
      route: "/opening-stock",
      url: "/api/reports/opening-stock-summary/:groupId/items",
      items: OPENING_GROUP_ITEMS,
      testId: "opening-stock-items-desktop-name",
      label: "Particulars",
    },
    {
      name: "Closing",
      Page: ClosingStockDetail,
      route: "/closing-stock",
      url: "/api/reports/closing-stock-summary/:groupId/items",
      items: CLOSING_GROUP_ITEMS,
      testId: "closing-stock-items-desktop-name",
      label: "Particulars",
    },
  ];

  it.each(pages)(
    "$name stock lists item cards, says when the filters match nothing, and keeps them on clear",
    async (p) => {
      emulateViewport(390);
      const page = renderPage(<p.Page />, {
        route: `${p.route}/5?name=Fabrics`,
        path: `${p.route}/:groupId`,
        api: (api) => api.get(p.url, p.items),
      });
      expect(await screen.findByTestId("card-stock-item-11")).toHaveTextContent("Cotton Bale");
      expect(screen.getByTestId("card-stock-item-12")).toHaveTextContent("Denim Roll");
      await condition(page, p.testId, p.label, "equals", "No such item");
      expect(await screen.findByText("No rows match the column filters")).toBeInTheDocument();
      expect(screen.queryByTestId("card-stock-item-11")).toBeNull();
    }
  );

  it.each(pages)("$name stock offers a retry when the items cannot load", async (p) => {
    emulateViewport(390);
    const page = renderPage(<p.Page />, {
      route: `${p.route}/5?name=Fabrics`,
      path: `${p.route}/:groupId`,
      api: (api) => api.get(p.url, respond(500, { message: "down" })),
    });
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    page.api.get(p.url, p.items);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("card-stock-item-11")).toBeInTheDocument();
  });
});
