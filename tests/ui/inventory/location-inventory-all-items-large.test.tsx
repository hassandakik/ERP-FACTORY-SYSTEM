/**
 * ERP Location Inventory → All Items with 1,200 items (performance collision
 * check): header rules run over the complete selected location before the rows
 * are fully rendered, including large matches, and the footer
 * total and the no-cost workbook cover every matching item in displayed order
 * with signed fractional quantities, mounted or not.
 */
import { screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { vi } from "vitest";
import { defined } from "@shared/defined";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { openLocationInventory, openWarehouseGroups, SHOP, stockRow } from "./locationInventoryPage";

/** Chunks below the first screenful never intersect, as in a browser that has not scrolled. */
class OffscreenIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "0px";
  readonly scrollMargin = "0px";
  readonly thresholds: readonly number[] = [];
  constructor(private callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback(
      [
        {
          isIntersecting: target.hasAttribute("data-rendered"),
          target,
          boundingClientRect: { height: 0 },
        } as IntersectionObserverEntry,
      ],
      this
    );
  }
  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

const ROWS = 1200;
const LATE = 200;
// The last 200 items are Winter with +0.375 / −0.125 quantities: 100 × 0.375 − 100 × 0.125 = 25.
const items = Array.from({ length: ROWS }, (_, i) => {
  const id = i + 1;
  const late = id > ROWS - LATE;
  return stockRow({
    stockItemId: id,
    stockItemName: `Item ${String(id).padStart(4, "0")}`,
    quantity: late ? (id % 2 ? "0.375" : "-0.125") : "1",
    averageRate: "2",
    ...(late ? { categoryId: 4, categoryName: "Winter" } : {}),
  });
});
// A row of another location in the same response is never counted or exported.
const stale = stockRow({ stockItemId: 9999, stockItemName: "Item stale", locationId: SHOP.id, categoryName: "Winter" });

const mounted = () => document.querySelectorAll('[data-testid^="row-item-desktop-"]').length;

function trackDownload() {
  const receive = vi.fn<(blob: Blob) => string>().mockReturnValue("blob:location-items");
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = receive;
      static revokeObjectURL = vi.fn();
    }
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  return receive;
}

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", OffscreenIntersectionObserver);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Location Inventory all items with 1,200 items", () => {
  it("filters the complete location before rendering and totals and exports every match", async () => {
    const receive = trackDownload();
    const page = openLocationInventory({
      api: (api) => {
        api.get("/api/locations/:id/inventory", ({ params }) => (params.id === "5" ? [...items, stale] : []));
        api.get("/api/excel-export/appearance", { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Co" });
      },
    });
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("button-view-all-items"));
    await screen.findByTestId("row-item-desktop-1");
    expect(mounted()).toBe(ROWS);
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();

    await page.user.click(screen.getByTestId("location-item-column-desktop-category"));
    const filter = within(await screen.findByRole("dialog", { name: "Category column filter" }));
    await page.user.click(filter.getByRole("button", { name: "Deselect all" }));
    await page.user.click(await filter.findByRole("checkbox", { name: "Winter" }));
    await page.user.click(filter.getByRole("button", { name: "Apply" }));

    await screen.findByTestId(`row-item-desktop-${ROWS - LATE + 1}`);
    expect(screen.queryByTestId("row-item-desktop-1")).toBeNull();
    expect(mounted()).toBe(LATE);
    const footer = defined(document.querySelector("tfoot"), "the table footer");
    expect(footer).toHaveTextContent("Filtered total");
    expect(footer).toHaveTextContent("25");

    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    expect(mounted()).toBe(LATE);
    expect(screen.getByTestId(`row-item-desktop-${ROWS}`)).toHaveTextContent(`Item ${ROWS}`);
    expect(screen.queryByTestId("row-item-desktop-9999")).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    expect(mounted()).toBe(LATE);

    await page.user.click(screen.getByTestId("button-export-location-items-no-cost"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Excel/ }));
    await waitFor(() => expect(receive).toHaveBeenCalledTimes(1));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await readBlob(receive.mock.calls[0][0]));
    const values = workbook.worksheets[0].getSheetValues().filter(Boolean) as unknown[][];
    const header = values.findIndex((row) => row.includes("Stock Code"));
    expect(values[header].slice(1)).toEqual(["Stock Code", "Item", "Category", "Quantity"]);
    const body = values.slice(header + 1, header + 1 + LATE);
    expect(body.map((row) => row[1])).toEqual(items.slice(ROWS - LATE).map((item) => item.stockItemCode));
    expect(body.at(-1)?.slice(1)).toEqual([`C${ROWS}`, `Item ${ROWS}`, "Winter", -0.125]);
    expect(values[header + 1 + LATE].slice(1)).toEqual(["TOTAL", undefined, undefined, 25]);
    expect(JSON.stringify(values)).not.toMatch(/stale|averageRate|totalValue/);
  }, 60_000);
});
