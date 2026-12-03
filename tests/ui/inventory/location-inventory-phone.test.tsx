/**
 * Location Inventory on a phone: the stock groups become cards with a summary
 * grid and a running total, and the page actions move into one Actions menu.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { openLocationInventory, openWarehouseGroups } from "./locationInventoryPage";

const files = vi.hoisted(() => ({ downloadFromUrl: vi.fn(async () => "file") }));
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl: files.downloadFromUrl,
}));

const desktopWidth = window.innerWidth;
beforeEach(() => {
  files.downloadFromUrl.mockClear();
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
});
afterEach(() => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: desktopWidth });
});

describe("Location Inventory – phone layout", () => {
  it("summarises the location and each stock group as cards", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);
    expect(screen.getByTestId("stock-groups-phone")).toBeInTheDocument();
    expect(screen.getByTestId("stock-groups-summary")).toHaveTextContent("Groups2Items3Qty (BL)12Value$ -30");
    expect(screen.getByTestId("row-group-1")).toHaveTextContent("Fruit");
    expect(screen.getByTestId("row-group-1")).toHaveTextContent("$ 30");
    expect(screen.getByTestId("stock-groups-total")).toHaveTextContent("Total · 3 items12 BL · $ -30");

    await page.user.click(within(screen.getByTestId("row-group-1")).getByRole("button", { name: "Open Fruit" }));
    expect(await screen.findByText("Apple")).toBeInTheDocument();
  });

  it("runs the location actions from the Actions menu", async () => {
    const page = openLocationInventory();
    await openWarehouseGroups(page);
    await page.user.click(screen.getByTestId("button-stock-groups-actions"));
    await page.user.click(await screen.findByTestId("button-show-zero"));
    expect(await screen.findByTestId("text-zero-stock-shown")).toHaveTextContent("Including zero-stock items.");

    await page.user.click(screen.getByTestId("button-stock-groups-actions"));
    await page.user.click(await screen.findByTestId("menu-export-pdf-nocost"));
    await waitFor(() =>
      expect(files.downloadFromUrl.mock.calls.map((call) => (call as unknown[])[0])).toEqual([
        "/api/locations/5/inventory/pdf?includeCost=0",
      ])
    );

    await page.user.click(screen.getByTestId("button-stock-groups-actions"));
    await page.user.click(await screen.findByTestId("button-view-all-items"));
    expect(await screen.findByText("Coat")).toBeInTheDocument();
  });
});
