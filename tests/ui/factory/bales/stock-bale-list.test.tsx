/**
 * In-stock bale list for one product (opened from inventory): availability
 * counts, each bale's status, the weight correction request, the Excel
 * export (file writer mocked) and the empty state.
 */
import { screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { vi } from "vitest";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryStockBaleList from "@/pages/factory/FactoryStockBaleList";
import { renderPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const LIST = "/api/factory/bale-stock-list";
const bales = [
  {
    id: 1,
    referenceNumber: "REF-1",
    baleCode: "B-1",
    weightKg: "45.5",
    stockEntryDate: "2026-11-02",
    finalizedAt: null,
    productionDate: null,
    workerName: "Ali",
    lockedInLoading: false,
    blockedByOrder: false,
  },
  {
    id: 2,
    referenceNumber: "REF-2",
    baleCode: "B-2",
    weightKg: "40",
    stockEntryDate: null,
    finalizedAt: null,
    productionDate: "2026-11-03",
    workerName: null,
    lockedInLoading: true,
    blockedByOrder: true,
  },
  {
    id: 3,
    referenceNumber: "REF-3",
    baleCode: "B-3",
    weightKg: "39.75",
    stockEntryDate: null,
    finalizedAt: "bad-date",
    productionDate: null,
    workerName: null,
    lockedInLoading: false,
    blockedByOrder: true,
  },
];

function open(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(<FactoryStockBaleList />, {
    appMode: "factory",
    route: "/factory/stock-bale-list?articleCode=HMD-101&productName=LADY%20DRESS&locationId=9&back=/factory/inventory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get(LIST, bales);
      api?.(fake);
    },
  });
}

describe("In-stock bale list", () => {
  it("lists the product's bales with their status and availability counts", async () => {
    const page = open();
    const first = await screen.findByTestId("row-bale-REF-1");
    expect(Object.fromEntries(page.api.callsTo("GET", LIST)[0].query.entries())).toEqual({
      articleCode: "HMD-101",
      locationId: "9",
    });
    expect(within(first).getByText("45.50")).toBeInTheDocument();
    expect(within(first).getByText("02 Nov 2026")).toBeInTheDocument();
    expect(within(first).getByText("Available")).toBeInTheDocument();
    expect(within(screen.getByTestId("row-bale-REF-2")).getByText("Loading")).toBeInTheDocument();
    const third = screen.getByTestId("row-bale-REF-3");
    expect(within(third).getByText("Reserved")).toBeInTheDocument();
    expect(within(third).getAllByText("—")).toHaveLength(2);
    expect(screen.getByText("1 available")).toBeInTheDocument();
    expect(screen.getByText("1 locked in loading")).toBeInTheDocument();
    expect(screen.getByText("1 reserved for order")).toBeInTheDocument();
  });

  it("corrects a bale's weight", async () => {
    const page = open({ api: (api) => api.patch("/api/factory/bales/:id/weight", { ok: true }) });
    const first = await screen.findByTestId("row-bale-REF-1");
    await page.user.click(within(first).getByTitle("Correct weight"));
    const weight = await screen.findByLabelText("New weight (kg)");
    await page.user.clear(weight);
    await page.user.type(weight, "44.2");
    await page.user.click(screen.getByTestId("button-confirm-weight"));
    await waitFor(() => expect(page.sent("PATCH", "/api/factory/bales/1/weight")).toEqual([{ weightKg: "44.200" }]));
  });

  it("exports the listed bales to Excel", async () => {
    const appearance = { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Test Co" };
    const page = open({ api: (api) => api.get("/api/excel-export/appearance", appearance) });
    await screen.findByTestId("row-bale-REF-1");
    await page.user.click(screen.getByRole("button", { name: "Export" }));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel" }));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1), { timeout: 4000 });
    const [blob, name] = downloads.downloadBlob.mock.calls[0];
    expect(name).toMatch(/^in-stock-bales-hmd-101.*\.xlsx$/);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await (blob as Blob).arrayBuffer());
    const values = book.worksheets[0].getSheetValues().flat().map(String);
    expect(values).toEqual(expect.arrayContaining(["REF-1", "B-1", "45.5", "Available", "Loading", "Reserved"]));
  });

  it("shows the empty state and goes back to the given page", async () => {
    const page = open({ api: (api) => api.get(LIST, []) });
    expect(await screen.findByText("No IN_STOCK bales found for HMD-101.")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(page.path()).toBe("/factory/inventory"));
  });
});
