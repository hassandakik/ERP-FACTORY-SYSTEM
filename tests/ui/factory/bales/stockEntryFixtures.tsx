/**
 * Shared set-up for the Bale Stock Entry tests: picker products, a warehouse,
 * workers with production positions, and helpers that drive the real scan box.
 */
import { screen } from "@testing-library/react";
import { vi } from "vitest";
import BaleStockEntry from "@/pages/factory/bale-stock-entry/BaleStockEntry";
import { renderPage, type RenderPageOptions, type RenderedPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

export const STOCK_ENTRY = "/api/factory/stock-entry";
export const LABEL_PRINTS = "/api/bale-label-prints";

export const products = [
  {
    id: 1,
    name: "LADY DRESS",
    code: "P1",
    articleCode: "HMD-101",
    weightPerBaleKg: "45",
    grade: "#1",
    categoryName: "Dresses",
    active: true,
  },
  { id: 2, name: "MEN SHIRT", code: "P2", articleCode: "HMD-202", weightPerBaleKg: null, active: true },
  { id: 3, name: "KIDS MIX", code: "P3", articleCode: "HMD-303", weightPerBaleKg: "30", active: true },
  { id: 4, name: "OLD STOCK", code: "P4", articleCode: "HMD-404", weightPerBaleKg: "30", active: false },
];

export const workers = [
  { id: 21, fullName: "Ali Presser", active: true },
  { id: 22, name: "Bea Baler", active: true },
  { id: 23, fullName: "Gone Worker", active: false },
];

export const positions = [
  { id: 31, name: "Press Line A", active: true, workerIds: [21, 22] },
  { id: 32, name: "Press Line B", active: true, workerIds: [22] },
];

export const today = () => new Date().toLocaleDateString("en-CA");

export function openStockEntry(options: RenderPageOptions = {}): RenderedPage {
  const { api, ...rest } = options;
  return renderPage(<BaleStockEntry />, {
    appMode: "factory",
    route: "/factory/stock-entry",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get("/api/factory/settings", {});
      fake.get("/api/factory/bale-products", products);
      fake.get("/api/locations", [
        { id: 9, name: "Main Store", active: true },
        { id: 10, name: "Closed Yard", active: false },
      ]);
      fake.get("/api/factory/categories", [
        { id: 5, name: "Dresses", isActive: true },
        { id: 6, name: "Retired", isActive: false },
      ]);
      fake.get("/api/factory/workers", workers);
      fake.get("/api/factory/worker-categories", [
        { id: 41, name: "Pressing Team", workerIds: [21] },
        { id: 42, name: "Sorting", workerIds: [22] },
      ]);
      fake.get("/api/factory/production-positions", positions);
      fake.get("/api/factory/customers", [
        { id: 51, legalName: "Acme Imports", active: true },
        { id: 52, legalName: "Dormant Ltd", active: false },
      ]);
      fake.get("/api/factory/bales/daily-summary", []);
      fake.get("/api/factory/label-design-colors", []);
      api?.(fake);
    },
  });
}

/** Type a code into the scan box; once the product list offers it, Enter adds it. */
export async function scanProduct(page: RenderedPage, code: string): Promise<void> {
  const input = await screen.findByTestId("input-scan-product");
  await page.user.type(input, code);
  await screen.findAllByRole("option");
  await page.user.keyboard("{Enter}");
}

export const cartRows = () => screen.queryAllByTestId(/^row-cart-\d+$/).map((row) => row.getAttribute("data-testid"));

export interface PrintWindow {
  closed: boolean;
  close: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
  print: ReturnType<typeof vi.fn>;
  document: {
    images: HTMLImageElement[];
    open: ReturnType<typeof vi.fn>;
    write: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
}

/** jsdom cannot open print tabs: hand back recordable fake windows instead. */
export function stubPrintWindows(): { windows: PrintWindow[]; open: ReturnType<typeof vi.spyOn> } {
  const windows: PrintWindow[] = [];
  const open = vi.spyOn(window, "open").mockImplementation(() => {
    const win: PrintWindow = {
      closed: false,
      close: vi.fn(() => {
        win.closed = true;
      }),
      focus: vi.fn(),
      print: vi.fn(),
      document: { images: [], open: vi.fn(), write: vi.fn(), close: vi.fn() },
    };
    windows.push(win);
    return win as unknown as Window;
  });
  return { windows, open };
}
