/**
 * Working through the POS price list: moving between price cells with the
 * keyboard, narrowing the list to what still needs a price, hiding locations and
 * exporting exactly what is on screen.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import POSPriceList from "@/pages/pos/POSPriceList";
import { renderPage, type RenderPageOptions } from "../pageHarness";
import { captureDownloads, EXCEL_APPEARANCE, sheetRows } from "../excelDownloads";
import { BLUE, BRANCH, MAIN, MASTERS, priceRow, RED, servePriceList } from "./posPriceListFixtures";

const SAVE = "/api/stock-items/:id/location-prices";
const HAT = priceRow(103, "Straw Hat", {
  stockGroupName: null,
  sellingPrice: "0",
  baseSellingPrice: "0",
  quantity: "0",
});

async function openAt(where: "all" | number, options: RenderPageOptions = {}) {
  const page = renderPage(<POSPriceList />, {
    ...options,
    api: (api) => {
      servePriceList(api, [BLUE, RED, HAT]);
      api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
      api.post(SAVE, { ok: true });
      options.api?.(api);
    },
  });
  await page.user.click(await screen.findByTestId(`button-location-${where}`));
  await screen.findByTestId(`row-price-${BLUE.stockItemId}`);
  return page;
}

const cell = (id: number, master?: number) => screen.findByTestId(`input-price-${id}${master ? `-${master}` : ""}`);
const savedPrices = (page: Awaited<ReturnType<typeof openAt>>) =>
  page.writes().map((write) => ({ path: write.path, body: write.body }));

describe("POS price list keyboard editing", () => {
  it("moves down and up a single location's prices, saving what was typed", async () => {
    const page = await openAt(MAIN.id);
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}`));
    const blue = await cell(BLUE.stockItemId);
    await page.user.clear(blue);
    await page.user.type(blue, "26{ArrowDown}");
    // The next price is ready to type as soon as the last one is saved.
    await waitFor(() => expect(screen.getByTestId(`input-price-${RED.stockItemId}`)).toHaveFocus());
    expect(savedPrices(page)).toEqual([
      { path: "/api/stock-items/101/location-prices", body: { locationId: MAIN.id, sellingPrice: "26" } },
    ]);
    // Left and right walk the same column when only one location is open.
    await page.user.type(await cell(RED.stockItemId), "31{ArrowRight}");
    await waitFor(() => expect(screen.getByTestId(`input-price-${HAT.stockItemId}`)).toHaveFocus());
    expect(savedPrices(page)[1].body).toEqual({ locationId: MAIN.id, sellingPrice: "31" });
    // Clicking away saves too, also after a cell was reached with the arrow keys.
    await page.user.type(await cell(HAT.stockItemId), "9");
    await page.user.click(screen.getByTestId("input-price-search"));
    await waitFor(() => expect(savedPrices(page)).toHaveLength(3));
    expect(savedPrices(page)[2].body).toEqual({ locationId: MAIN.id, sellingPrice: "9" });
  });

  it("walks across the locations and on to the next item", async () => {
    const page = await openAt("all");
    const focused = (id: number, master: number) =>
      waitFor(() => {
        const input = screen.getByTestId(`input-price-${id}-${master}`);
        expect(input).toHaveFocus();
        return input;
      });
    const enter = async (field: HTMLElement, keys: string) => {
      await page.user.clear(field);
      await page.user.type(field, keys);
    };
    await page.user.click(screen.getByTestId(`cell-price-${BLUE.stockItemId}-${MAIN.id}`));
    await enter(await focused(BLUE.stockItemId, MAIN.id), "21{Enter}");
    const branch = await focused(BLUE.stockItemId, BRANCH.id);
    expect(branch).toHaveValue("22");
    await enter(branch, "23{ArrowRight}");
    // Back to the last location of the item above, then one location left.
    await enter(await focused(RED.stockItemId, MAIN.id), "30{ArrowLeft}");
    await focused(BLUE.stockItemId, BRANCH.id);
    await page.user.keyboard("{ArrowLeft}");
    await focused(BLUE.stockItemId, MAIN.id);
    expect(savedPrices(page).slice(0, 3)).toEqual([
      { path: "/api/stock-items/101/location-prices", body: { locationId: MAIN.id, sellingPrice: "21" } },
      { path: "/api/stock-items/101/location-prices", body: { locationId: BRANCH.id, sellingPrice: "23" } },
      { path: "/api/stock-items/102/location-prices", body: { locationId: MAIN.id, sellingPrice: "30" } },
    ]);
  });
});

describe("POS price list filters", () => {
  it("lists the unpriced items by group and lets groups be hidden", async () => {
    const page = await openAt(MAIN.id);
    await page.user.click(screen.getByTestId("button-show-unpriced"));
    expect(screen.queryByTestId("row-price-101")).toBeNull();
    expect(screen.getByTestId("row-price-102")).toBeInTheDocument();
    expect(screen.getByTestId("row-price-103")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("chip-unpriced-group-(No Group)"));
    expect(screen.queryByTestId("row-price-103")).toBeNull();
    await page.user.click(screen.getByTestId("chip-unpriced-group-(No Group)"));
    expect(screen.getByTestId("row-price-103")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-hide-all-unpriced-groups"));
    expect(screen.queryByTestId("row-price-102")).toBeNull();
    await page.user.click(screen.getByTestId("button-show-all-unpriced-groups"));
    expect(screen.getByTestId("row-price-102")).toBeInTheDocument();
  });

  it("hides items without stock and finds an item by its code", async () => {
    const page = await openAt(MAIN.id);
    await page.user.click(screen.getByTestId("button-hide-zero-qty"));
    expect(screen.queryByTestId("row-price-103")).toBeNull();
    await page.user.type(screen.getByTestId("input-price-search"), "a102");
    expect(screen.queryByTestId("row-price-101")).toBeNull();
    expect(screen.getByTestId("row-price-102")).toBeInTheDocument();
  });

  it("shows and hides location columns", async () => {
    const page = await openAt("all");
    await page.user.click(screen.getByTestId(`chip-location-${BRANCH.id}`));
    expect(screen.queryByTestId(`cell-price-101-${BRANCH.id}`)).toBeNull();
    expect(screen.getByTestId(`cell-price-101-${MAIN.id}`)).toBeInTheDocument();
    await page.user.click(screen.getByTestId(`chip-location-${BRANCH.id}`));
    expect(screen.getByTestId(`cell-price-101-${BRANCH.id}`)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-hide-all-locations"));
    expect(screen.queryByTestId(`cell-price-101-${MAIN.id}`)).toBeNull();
    await page.user.click(screen.getByTestId("button-show-all-locations"));
    expect(screen.getByTestId(`cell-price-101-${MAIN.id}`)).toBeInTheDocument();
  });
});

describe("POS price list workbooks", () => {
  const downloads = captureDownloads();

  it("exports the prices, costs and sales of the open location", async () => {
    const page = await openAt(MAIN.id);
    await page.user.type(screen.getByTestId("input-price-search"), "shirt");
    await page.user.click(screen.getByTestId("button-export-price-list"));
    const { name, workbook } = await downloads.workbook();
    expect(name).toBe("price_list_Main search shirt_2026-06-15.xlsx");
    const rows = sheetRows(workbook.getWorksheet("Price List"));
    const header = rows.findIndex((row) => row[0] === "Code");
    expect(rows.slice(header, header + 3)).toEqual([
      [
        "Code",
        "Item Name",
        "Group",
        "Cost Price",
        "Cost + Offloading",
        "Highest Price Sold",
        "Lowest Price Sold",
        "Qty Sold",
        "Selling Price",
        "Qty in Stock",
      ],
      ["A101", "Blue Shirt", "Clothes", 10, 12.5, 24, 19, 7, 20, 5],
      ["A102", "Red Shirt", "Clothes", 10, 12.5, 24, 19, 7, null, 3],
    ]);
  });

  it("exports every location's price in a sheet that can be uploaded again", async () => {
    const page = await openAt("all", {
      api: (api) =>
        api.get("/api/pos/price-list-by-masters", {
          ...MASTERS,
          items: [...MASTERS.items, { ...HAT, code: null, costPrice: null, offloadingCost: null, totalQuantity: null }],
        }),
    });
    await page.user.click(screen.getByTestId("button-export-price-list"));
    const { name, workbook } = await downloads.workbook();
    expect(name).toBe("price_list_all locations_2026-06-15.xlsx");
    expect(sheetRows(workbook.getWorksheet("Price List")).slice(0, 4)).toEqual([
      ["Code", "Item Name", "Group", "Cost Price", "Cost + Offloading", "Total Qty", "Main", "Branch"],
      ["A101", "Blue Shirt", "Clothes", 10, 12.5, 8, 20, 22],
      ["A102", "Red Shirt", "Clothes", 10, 12.5, 0, null, null],
      [null, "Straw Hat", null, null, null, 0, null, null],
    ]);
  });

  it("downloads a template with today's prices to fill in", async () => {
    const page = await openAt("all");
    await page.user.click(screen.getByTestId("button-download-price-template"));
    const { name, workbook } = await downloads.workbook();
    expect(name).toBe("price_list_template_2026-06-15.xlsx");
    expect(sheetRows(workbook.getWorksheet("Price List"))).toEqual([
      ["Code", "Item Name", "Group", "Main", "Branch"],
      ["A101", "Blue Shirt", "Clothes", 20, 22],
      ["A102", "Red Shirt", "Clothes", "", ""],
    ]);
  });

  it("refuses a file that is empty or is not a workbook", async () => {
    const page = await openAt("all");
    const input = screen.getByTestId("input-import-price-file");
    await page.user.upload(input, new File(["not a workbook"], "prices.xlsx"));
    expect(await screen.findByText("Could not read file")).toBeInTheDocument();
    const { ExcelJS } = await import("@/lib/excelHelper");
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Price List").addRow(["Code", "Main"]);
    await page.user.upload(input, new File([await workbook.xlsx.writeBuffer()], "empty.xlsx"));
    expect(await screen.findByText("Empty file")).toBeInTheDocument();
    expect(within(document.body).queryByRole("dialog")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
